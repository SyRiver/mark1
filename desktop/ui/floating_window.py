"""Native desktop companion: frameless, always-on-top Agent Pulse floating card."""

from __future__ import annotations

import logging
import os
import threading
import time
from collections import deque
from datetime import datetime
from typing import Any

from PySide6.QtCore import QPoint, QSize, Qt, QTimer, Signal, Slot
from PySide6.QtGui import QAction, QColor, QIcon, QPainter, QPainterPath, QPen, QPixmap
from PySide6.QtWidgets import (
    QApplication,
    QFrame,
    QHBoxLayout,
    QLabel,
    QMenu,
    QProgressBar,
    QPushButton,
    QSizePolicy,
    QSystemTrayIcon,
    QVBoxLayout,
    QWidget,
)

from core.billing import BillingState, DshAccountBilling
from core.config import load_config, save_config
from core.dsh_monitor import DshMonitor, DshSnapshot, DshTask
from core.system_monitor import AgentMetrics, SystemMonitor, SystemSnapshot, format_speed
from ui.settings_dialog import SettingsDialog

log = logging.getLogger("agentpulse.desktop")


def set_text(label: QLabel, text: str) -> None:
    if label.text() != text:
        label.setText(text)


def fmt_tokens(n: int) -> str:
    if n >= 1_000_000:
        return f"{n / 1_000_000:.2f}M"
    if n >= 1_000:
        return f"{n / 1_000:.1f}K"
    return str(n)


def fmt_money(value: float | None, approx: bool = False) -> str:
    if value is None:
        return "--"
    prefix = "≈" if approx else ""
    if value >= 100:
        return f"{prefix}¥{value:,.0f}"
    if value >= 1:
        return f"{prefix}¥{value:.2f}"
    if value >= 0.0001:
        return f"{prefix}¥{value:.4f}"
    return f"{prefix}¥{value:.6f}"


def fmt_speed_short(bps: float) -> str:
    text = format_speed(bps)
    return text.replace("B/s", "B").replace("/s", "")


def fmt_ago(ts: float) -> str:
    if not ts:
        return "--"
    delta = time.time() - ts
    if delta < 60:
        return "刚刚"
    if delta < 3600:
        return f"{int(delta // 60)} 分钟前"
    if delta < 86400:
        return f"{int(delta // 3600)} 小时前"
    return datetime.fromtimestamp(ts).strftime("%m-%d %H:%M")


class SparklineWidget(QWidget):
    def __init__(self, parent: QWidget | None = None) -> None:
        super().__init__(parent)
        self.setFixedHeight(30)
        self._values: deque[float] = deque([0.0] * 40, maxlen=40)
        self._line_color = QColor("#38bdf8")

    def push(self, val: float) -> None:
        self._values.append(max(0.0, min(100.0, val)))
        self._line_color = QColor("#f59e0b") if val >= 70.0 else QColor("#38bdf8")
        self.update()

    def paintEvent(self, event: Any) -> None:
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        w = self.width()
        h = self.height()
        vals = list(self._values)
        if w <= 4 or h <= 4 or len(vals) < 2:
            painter.end()
            return

        step_x = (w - 4) / (len(vals) - 1)
        path = QPainterPath()
        for idx, v in enumerate(vals):
            x = 2 + idx * step_x
            y = h - 3 - (v / 100.0) * (h - 6)
            if idx == 0:
                path.moveTo(x, y)
            else:
                path.lineTo(x, y)

        fill_path = QPainterPath(path)
        fill_path.lineTo(2 + (len(vals) - 1) * step_x, h - 2)
        fill_path.lineTo(2, h - 2)
        fill_path.closeSubpath()

        fill_col = QColor(self._line_color)
        fill_col.setAlpha(38)
        painter.fillPath(fill_path, fill_col)
        painter.setPen(QPen(self._line_color, 1.8))
        painter.drawPath(path)
        painter.end()


def create_tray_icon() -> QIcon:
    pix = QPixmap(64, 64)
    pix.fill(Qt.GlobalColor.transparent)
    p = QPainter(pix)
    p.setRenderHint(QPainter.RenderHint.Antialiasing)
    p.setBrush(QColor("#0f172a"))
    p.setPen(QPen(QColor("#38bdf8"), 4))
    p.drawRoundedRect(6, 6, 52, 52, 14, 14)
    p.setPen(
        QPen(
            QColor("#22c55e"),
            4.5,
            Qt.PenStyle.SolidLine,
            Qt.PenCapStyle.RoundCap,
            Qt.PenJoinStyle.RoundJoin,
        )
    )
    path = QPainterPath()
    path.moveTo(14, 34)
    path.lineTo(24, 34)
    path.lineTo(30, 18)
    path.lineTo(36, 46)
    path.lineTo(42, 30)
    path.lineTo(50, 30)
    p.drawPath(path)
    p.end()
    return QIcon(pix)


class FloatingWindow(QWidget):
    sys_ready = Signal(object)
    dsh_ready = Signal(object)
    billing_ready = Signal(object)

    def __init__(self) -> None:
        super().__init__()
        self.cfg = load_config()
        self.show_dsh_panel = bool(self.cfg.get("features", {}).get("dsh_panel", True))
        win = self.cfg["window"]
        temp_cfg = self.cfg.get("temperature", {})
        self.sys_mon = SystemMonitor(
            temp_mode=str(temp_cfg.get("mode", "auto")),
            temp_poll_ms=int(temp_cfg.get("poll_ms", 1000)),
        )
        dsh_cfg = self.cfg.get("dsh", {})
        self.dsh_mon = DshMonitor(
            sessions_dir=str(dsh_cfg.get("sessions_dir", "~/.dsh/sessions")),
            cache_dir=str(dsh_cfg.get("cache_dir", "~/.dsh/storages/session_projcache/sessions")),
            pricing=dsh_cfg.get("pricing") or {},
            recent_tasks=int(dsh_cfg.get("recent_tasks", 3)),
            mask_titles=bool(dsh_cfg.get("mask_task_titles", True)),
            currency=str(dsh_cfg.get("currency", "CNY")),
        )
        self.billing = DshAccountBilling(
            interval_s=float(dsh_cfg.get("billing_poll_ms", 60000)) / 1000.0
        )
        self.dsh_mon.blended_override = self.billing.state.rate_per_million
        self._billing = BillingState()
        self._last_dsh: DshSnapshot | None = None
        self._last_snapshot: SystemSnapshot | None = None
        self._agent_rows: dict[str, dict[str, Any]] = {}
        self._agent_order: list[str] = []
        self._task_rows: list[dict[str, Any]] = []
        self._adjust_pending = False
        self._drag_pos: QPoint | None = None
        self._quitting = False
        self._busy = {"sys": False, "dsh": False, "billing": False}
        self._settings_dlg: SettingsDialog | None = None

        self._setup_window_flags()
        self._build_ui()
        self._apply_theme_and_opacity()
        self._setup_tray()
        self._apply_compact_state(bool(win.get("compact", False)))
        self._restore_visible_position(int(win.get("x", -1)), int(win.get("y", -1)))

        self.sys_ready.connect(self._on_sys_updated)
        self.dsh_ready.connect(self._on_dsh_updated)
        self.billing_ready.connect(self._on_billing_updated)

        self.sys_timer = QTimer(self)
        self.sys_timer.timeout.connect(self._tick_system)
        self.sys_timer.start(int(win.get("refresh_ms", 500)))

        self.dsh_timer = QTimer(self)
        self.dsh_timer.timeout.connect(self._tick_dsh)
        if self.show_dsh_panel:
            self.dsh_timer.start(700)

        self.billing_timer = QTimer(self)
        self.billing_timer.timeout.connect(self._tick_billing)
        if self.show_dsh_panel and dsh_cfg.get("billing_source", "dsh-account") != "none":
            self.billing_timer.start(max(15000, int(dsh_cfg.get("billing_poll_ms", 60000))))

        QTimer.singleShot(20, self._tick_system)
        if self.show_dsh_panel:
            QTimer.singleShot(40, self._tick_dsh)
            QTimer.singleShot(400, self._tick_billing)

    # ------------------------------------------------------------ window

    def _setup_window_flags(self) -> None:
        flags = Qt.WindowType.FramelessWindowHint | Qt.WindowType.Tool
        if self.cfg["window"].get("always_on_top", True):
            flags |= Qt.WindowType.WindowStaysOnTopHint
        self.setWindowFlags(flags)
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)

    def _restore_visible_position(self, x: int, y: int) -> None:
        screens = QApplication.screens()
        if not screens:
            self.move(60, 60)
            return
        in_any = False
        for screen in screens:
            avail = screen.availableGeometry()
            if avail.left() <= x <= avail.right() - 160 and avail.top() <= y <= avail.bottom() - 120:
                in_any = True
                break
        if in_any:
            self.move(x, y)
            self._clamp_to_screen()
            return
        avail = QApplication.primaryScreen().availableGeometry()
        nx = max(avail.left() + 20, avail.right() - self.width() - 28)
        ny = avail.top() + 36
        self.move(nx, ny)
        self.cfg["window"]["x"] = nx
        self.cfg["window"]["y"] = ny
        save_config(self.cfg)

    def _clamp_to_screen(self) -> None:
        screen = QApplication.screenAt(self.frameGeometry().center()) or QApplication.primaryScreen()
        if screen is None:
            return
        avail = screen.availableGeometry()
        pos = self.pos()
        nx, ny = pos.x(), pos.y()
        if nx + self.width() > avail.right():
            nx = avail.right() - self.width() - 8
        if ny + self.height() > avail.bottom():
            ny = avail.bottom() - self.height() - 8
        nx = max(avail.left() + 4, nx)
        ny = max(avail.top() + 4, ny)
        if (nx, ny) != (pos.x(), pos.y()):
            self.move(nx, ny)

    def _base_width(self) -> int:
        return 290 if getattr(self, "_compact", False) else 336

    # ------------------------------------------------------------ ui

    def _build_ui(self) -> None:
        outer = QVBoxLayout(self)
        outer.setContentsMargins(4, 4, 4, 4)

        self.card = QFrame()
        self.card.setObjectName("MainCard")
        outer.addWidget(self.card)

        self.card_layout = QVBoxLayout(self.card)
        self.card_layout.setContentsMargins(10, 8, 10, 8)
        self.card_layout.setSpacing(7)

        header = QHBoxLayout()
        header.setSpacing(6)
        self.live_dot = QLabel("●")
        self.live_dot.setStyleSheet("color: #22c55e; font-size: 11px;")
        self.title_lbl = QLabel("Agent Pulse")
        self.title_lbl.setStyleSheet("font-weight: 600; font-size: 12px;")
        self.sample_lbl = QLabel("")
        self.sample_lbl.setObjectName("MutedText")
        self.sample_lbl.setToolTip("单轮采样耗时（毫秒）")
        header.addWidget(self.live_dot)
        header.addWidget(self.title_lbl)
        header.addWidget(self.sample_lbl)
        header.addStretch()

        self.btn_pin = QPushButton("顶")
        self.btn_pin.setFixedSize(22, 20)
        self.btn_pin.setToolTip("切换始终置顶")
        self.btn_pin.clicked.connect(self._toggle_pin)
        self.btn_compact = QPushButton("缩")
        self.btn_compact.setFixedSize(22, 20)
        self.btn_compact.setToolTip("切换紧凑/完整模式")
        self.btn_compact.clicked.connect(self._toggle_compact)
        self.btn_settings = QPushButton("设")
        self.btn_settings.setFixedSize(22, 20)
        self.btn_settings.setToolTip("打开设置")
        self.btn_settings.clicked.connect(self.open_settings)
        self.btn_hide = QPushButton("—")
        self.btn_hide.setFixedSize(22, 20)
        self.btn_hide.setToolTip("最小化到托盘")
        self.btn_hide.clicked.connect(self.hide)
        for button in (self.btn_pin, self.btn_compact, self.btn_settings, self.btn_hide):
            button.setObjectName("IconBtn")
            header.addWidget(button)
        self.card_layout.addLayout(header)

        self.full_widget = QWidget()
        full_lay = QVBoxLayout(self.full_widget)
        full_lay.setContentsMargins(0, 0, 0, 0)
        full_lay.setSpacing(8)

        sys_row = QHBoxLayout()
        sys_row.setSpacing(6)
        self.cpu_val = QLabel("0.0%")
        self.cpu_temp_lbl = QLabel("--°C")
        self.cpu_temp_lbl.setObjectName("MutedText")
        self.cpu_bar = self._make_bar("#38bdf8")
        sys_row.addWidget(self._make_sys_box("CPU", self.cpu_val, self.cpu_bar, self.cpu_temp_lbl), 1)
        self.mem_val = QLabel("0/0G")
        self.mem_bar = self._make_bar("#a78bfa")
        sys_row.addWidget(self._make_sys_box("内存", self.mem_val, self.mem_bar), 1)
        self.net_val = QLabel("0K/s")
        self.net_sub = QLabel("↑0 ↓0")
        self.net_sub.setObjectName("MutedText")
        sys_row.addWidget(self._make_net_box("网络", self.net_val, self.net_sub), 1)
        full_lay.addLayout(sys_row)

        spark_box = QFrame()
        spark_box.setObjectName("SubCard")
        spark_lay = QHBoxLayout(spark_box)
        spark_lay.setContentsMargins(8, 5, 8, 5)
        self.spark_lbl = QLabel("CPU 趋势")
        self.spark_lbl.setObjectName("MutedText")
        self.spark = SparklineWidget()
        spark_lay.addWidget(self.spark_lbl)
        spark_lay.addWidget(self.spark, 1)
        full_lay.addWidget(spark_box)

        ag_head = QHBoxLayout()
        ag_title = QLabel("Agent 客户端占用")
        ag_title.setObjectName("SectionTitle")
        self.ag_count_lbl = QLabel("0 个运行中")
        self.ag_count_lbl.setObjectName("MutedText")
        ag_head.addWidget(ag_title)
        ag_head.addStretch()
        ag_head.addWidget(self.ag_count_lbl)
        full_lay.addLayout(ag_head)

        self.agent_container = QVBoxLayout()
        self.agent_container.setContentsMargins(0, 0, 0, 0)
        self.agent_container.setSpacing(5)
        full_lay.addLayout(self.agent_container)

        self.dsh_section = self._build_dsh_section()
        full_lay.addWidget(self.dsh_section)

        self.card_layout.addWidget(self.full_widget)

        self.compact_widget = QWidget()
        comp_lay = QVBoxLayout(self.compact_widget)
        comp_lay.setContentsMargins(0, 0, 0, 0)
        comp_lay.setSpacing(4)
        self.comp_sys_lbl = QLabel("CPU 0% · RAM 0G")
        self.comp_ag_lbl = QLabel("暂无活跃 Agent")
        self.comp_dsh_lbl = QLabel("DSH --")
        for label in (self.comp_sys_lbl, self.comp_ag_lbl, self.comp_dsh_lbl):
            label.setStyleSheet("font-size: 11px;")
            label.setWordWrap(True)
            comp_lay.addWidget(label)
        self.card_layout.addWidget(self.compact_widget)

    def _build_dsh_section(self) -> QWidget:
        section = QWidget()
        lay = QVBoxLayout(section)
        lay.setContentsMargins(0, 0, 0, 0)
        lay.setSpacing(4)

        head = QHBoxLayout()
        head.setSpacing(6)
        title = QLabel("DSH 用量")
        title.setObjectName("SectionTitle")
        self.dsh_state_lbl = QLabel("○ 等待")
        self.dsh_state_lbl.setObjectName("MutedText")
        head.addWidget(title)
        head.addStretch()
        head.addWidget(self.dsh_state_lbl)
        lay.addLayout(head)

        money = QHBoxLayout()
        money.setSpacing(6)
        self.dsh_balance_lbl = QLabel("余额 --")
        self.dsh_balance_lbl.setStyleSheet("font-size: 12px; font-weight: 600; color: #4ade80;")
        self.dsh_today_lbl = QLabel("今日 --")
        self.dsh_today_lbl.setStyleSheet("font-size: 12px; font-weight: 600; color: #38bdf8;")
        money.addWidget(self.dsh_balance_lbl)
        money.addStretch()
        money.addWidget(self.dsh_today_lbl)
        lay.addLayout(money)

        self.dsh_meta_lbl = QLabel("TPS -- · --")
        self.dsh_meta_lbl.setObjectName("MutedText")
        self.dsh_meta_lbl.setWordWrap(True)
        lay.addWidget(self.dsh_meta_lbl)

        tasks_head = QHBoxLayout()
        tasks_title = QLabel("近三次任务")
        tasks_title.setObjectName("MutedText")
        self.dsh_task_count_lbl = QLabel("")
        self.dsh_task_count_lbl.setObjectName("MutedText")
        tasks_head.addWidget(tasks_title)
        tasks_head.addStretch()
        tasks_head.addWidget(self.dsh_task_count_lbl)
        lay.addLayout(tasks_head)

        self.dsh_task_container = QVBoxLayout()
        self.dsh_task_container.setContentsMargins(0, 0, 0, 0)
        self.dsh_task_container.setSpacing(3)
        lay.addLayout(self.dsh_task_container)

        self.dsh_note_lbl = QLabel("")
        self.dsh_note_lbl.setObjectName("MutedText")
        self.dsh_note_lbl.setWordWrap(True)
        self.dsh_note_lbl.hide()
        lay.addWidget(self.dsh_note_lbl)

        for _ in range(3):
            row = QFrame()
            row.setObjectName("TaskRow")
            row_lay = QVBoxLayout(row)
            row_lay.setContentsMargins(7, 4, 7, 4)
            row_lay.setSpacing(2)
            top = QHBoxLayout()
            top.setSpacing(6)
            name = QLabel("")
            name.setStyleSheet("font-size: 11px; font-weight: 600;")
            cost = QLabel("")
            cost.setStyleSheet("font-size: 11px; font-weight: 600; color: #fbbf24;")
            top.addWidget(name, 1)
            top.addWidget(cost, 0)
            sub = QLabel("")
            sub.setObjectName("MutedText")
            row_lay.addLayout(top)
            row_lay.addWidget(sub)
            row.hide()
            self.dsh_task_container.addWidget(row)
            self._task_rows.append({"frame": row, "name": name, "cost": cost, "sub": sub})

        lay.addStretch(1)
        if not self.show_dsh_panel:
            section.hide()
        return section

    def _make_bar(self, color: str) -> QProgressBar:
        bar = QProgressBar()
        bar.setRange(0, 100)
        bar.setTextVisible(False)
        bar.setFixedHeight(4)
        bar.setMinimumWidth(0)
        bar.setSizePolicy(QSizePolicy.Policy.Ignored, QSizePolicy.Policy.Fixed)
        bar.setStyleSheet(
            f"QProgressBar {{ background: rgba(148,163,184,0.2); border-radius: 2px; border: none; }}"
            f"QProgressBar::chunk {{ background: {color}; border-radius: 2px; }}"
        )
        return bar

    def _make_sys_box(
        self, title: str, val_lbl: QLabel, bar: QProgressBar, extra_lbl: QLabel | None = None
    ) -> QFrame:
        box = QFrame()
        box.setObjectName("SubCard")
        box.setSizePolicy(QSizePolicy.Policy.Ignored, QSizePolicy.Policy.Preferred)
        lay = QVBoxLayout(box)
        lay.setContentsMargins(6, 4, 6, 4)
        lay.setSpacing(2)
        top = QHBoxLayout()
        top.setContentsMargins(0, 0, 0, 0)
        top.setSpacing(2)
        label = QLabel(title)
        label.setObjectName("MutedText")
        top.addWidget(label)
        if extra_lbl is not None:
            top.addStretch()
            top.addWidget(extra_lbl)
        val_lbl.setStyleSheet("font-size: 12px; font-weight: 600;")
        lay.addLayout(top)
        lay.addWidget(val_lbl)
        lay.addWidget(bar)
        return box

    def _make_net_box(self, title: str, val_lbl: QLabel, sub_lbl: QLabel) -> QFrame:
        box = QFrame()
        box.setObjectName("SubCard")
        box.setSizePolicy(QSizePolicy.Policy.Ignored, QSizePolicy.Policy.Preferred)
        lay = QVBoxLayout(box)
        lay.setContentsMargins(6, 4, 6, 4)
        lay.setSpacing(2)
        label = QLabel(title)
        label.setObjectName("MutedText")
        val_lbl.setStyleSheet("font-size: 12px; font-weight: 600;")
        sub_lbl.setWordWrap(True)
        lay.addWidget(label)
        lay.addWidget(val_lbl)
        lay.addWidget(sub_lbl)
        return box

    def _apply_theme_and_opacity(self) -> None:
        win = self.cfg["window"]
        theme = win.get("theme", "dark")
        self.setWindowOpacity(float(win.get("opacity", 0.92)))
        if theme == "light":
            bg = "rgba(248, 250, 252, 238)"
            sub_bg = "rgba(226, 232, 240, 145)"
            border = "rgba(15, 23, 42, 36)"
            fg = "#0f172a"
            muted = "#475569"
            btn_bg = "rgba(148, 163, 184, 50)"
        else:
            bg = "rgba(15, 23, 42, 230)"
            sub_bg = "rgba(30, 41, 59, 180)"
            border = "rgba(148, 163, 184, 58)"
            fg = "#e2e8f0"
            muted = "#94a3b8"
            btn_bg = "rgba(148, 163, 184, 38)"

        self.setStyleSheet(
            f"""
            #MainCard {{
                background-color: {bg};
                border: 1px solid {border};
                border-radius: 13px;
                color: {fg};
            }}
            #SubCard {{
                background-color: {sub_bg};
                border: 1px solid {border};
                border-radius: 8px;
            }}
            #TaskRow {{
                background-color: rgba(148, 163, 184, 18);
                border: none;
                border-radius: 6px;
            }}
            QLabel {{ color: {fg}; font-family: "Microsoft YaHei UI", "Segoe UI", sans-serif; }}
            #MutedText {{ color: {muted}; font-size: 10px; }}
            #SectionTitle {{ font-size: 11px; font-weight: 600; }}
            #IconBtn {{
                background-color: {btn_bg};
                color: {fg};
                border: none;
                border-radius: 5px;
                font-size: 10px;
                font-weight: 600;
            }}
            #IconBtn:hover {{ background-color: rgba(59, 130, 246, 150); color: #ffffff; }}
            """
        )
        pinned = bool(win.get("always_on_top", True))
        self.btn_pin.setStyleSheet(
            "background-color: #2563eb; color: #ffffff; border-radius: 5px; font-size: 10px; font-weight: 600;"
            if pinned
            else ""
        )

    def _setup_tray(self) -> None:
        self.tray = QSystemTrayIcon(create_tray_icon(), self)
        self.tray.setToolTip("Agent Pulse 桌面悬浮监测")
        menu = QMenu()
        act_toggle = QAction("显示 / 隐藏悬浮窗", self)
        act_toggle.triggered.connect(self._toggle_visible)
        act_compact = QAction("切换紧凑 / 完整模式", self)
        act_compact.triggered.connect(self._toggle_compact)
        act_refresh = QAction("立即刷新", self)
        act_refresh.triggered.connect(self._refresh_all)
        act_settings = QAction("设置...", self)
        act_settings.triggered.connect(self.open_settings)
        act_quit = QAction("退出 Agent Pulse", self)
        act_quit.triggered.connect(self.quit_app)
        menu.addAction(act_toggle)
        menu.addAction(act_compact)
        menu.addAction(act_refresh)
        menu.addSeparator()
        menu.addAction(act_settings)
        menu.addSeparator()
        menu.addAction(act_quit)
        self.tray.setContextMenu(menu)
        self.tray.activated.connect(self._on_tray_activated)
        self.tray.show()

    def _on_tray_activated(self, reason: QSystemTrayIcon.ActivationReason) -> None:
        if reason in (
            QSystemTrayIcon.ActivationReason.Trigger,
            QSystemTrayIcon.ActivationReason.DoubleClick,
        ):
            self._toggle_visible()

    def _toggle_visible(self) -> None:
        if self.isVisible():
            self.hide()
        else:
            self.show()
            self.raise_()

    def _toggle_pin(self) -> None:
        current = bool(self.cfg["window"].get("always_on_top", True))
        self.cfg["window"]["always_on_top"] = not current
        save_config(self.cfg)
        self._setup_window_flags()
        self._apply_theme_and_opacity()
        self.show()

    def _toggle_compact(self) -> None:
        current = bool(self.cfg["window"].get("compact", False))
        self._apply_compact_state(not current)
        self.cfg["window"]["compact"] = not current
        save_config(self.cfg)

    def _apply_compact_state(self, compact: bool) -> None:
        self._compact = bool(compact)
        self.full_widget.setVisible(not compact)
        self.compact_widget.setVisible(compact)
        self.btn_compact.setText("展" if compact else "缩")
        self.setFixedWidth(self._base_width())
        self._request_adjust()

    # ------------------------------------------------------------ sampling

    def _tick_system(self) -> None:
        if self._busy["sys"]:
            return
        self._busy["sys"] = True
        agents = list(self.cfg.get("agents", []))

        def worker() -> None:
            try:
                snapshot = self.sys_mon.collect(agents)
            except Exception:
                snapshot = None
            finally:
                self._busy["sys"] = False
            if snapshot is not None:
                self.sys_ready.emit(snapshot)

        threading.Thread(target=worker, daemon=True, name="ap-desktop-sys").start()

    def _tick_dsh(self) -> None:
        if not self.show_dsh_panel or self._busy["dsh"]:
            return
        self._busy["dsh"] = True

        def worker() -> None:
            try:
                snapshot = self.dsh_mon.snapshot()
            except Exception:
                snapshot = None
            finally:
                self._busy["dsh"] = False
            if snapshot is not None:
                self.dsh_ready.emit(snapshot)

        threading.Thread(target=worker, daemon=True, name="ap-desktop-dsh").start()

    def _tick_billing(self) -> None:
        if self._busy["billing"]:
            return
        self._busy["billing"] = True

        def worker() -> None:
            try:
                state = self.billing.poll()
            except Exception:
                state = None
            finally:
                self._busy["billing"] = False
            if state is not None:
                self.billing_ready.emit(state)

        threading.Thread(target=worker, daemon=True, name="ap-desktop-billing").start()

    def _refresh_all(self) -> None:
        self._tick_system()
        if self.show_dsh_panel:
            self._tick_dsh()
            self._tick_billing()

    # ------------------------------------------------------------ render

    @Slot(object)
    def _on_sys_updated(self, snapshot: SystemSnapshot) -> None:
        try:
            self._apply_sys(snapshot)
        except Exception:
            log.exception("渲染系统数据失败")

    def _apply_sys(self, snapshot: SystemSnapshot) -> None:
        self._last_snapshot = snapshot
        set_text(self.cpu_val, f"{snapshot.cpu_percent:.1f}%")
        self.cpu_bar.setValue(min(100, int(round(snapshot.cpu_percent))))
        set_text(self.mem_val, f"{snapshot.memory_used_gb:.1f}/{snapshot.memory_total_gb:.0f}G")
        self.mem_bar.setValue(min(100, int(round(snapshot.memory_percent))))
        set_text(self.net_val, format_speed(snapshot.net_up_bps + snapshot.net_down_bps))
        set_text(
            self.net_sub,
            f"↑{fmt_speed_short(snapshot.net_up_bps)} ↓{fmt_speed_short(snapshot.net_down_bps)}",
        )
        self.spark.push(snapshot.cpu_percent)
        set_text(self.sample_lbl, f"{snapshot.sample_ms:.0f}ms")
        self.sample_lbl.setToolTip(
            f"单轮采样 {snapshot.sample_ms:.0f} ms · {snapshot.process_total} 个进程 · {snapshot.cpu_count} 线程"
        )
        self._render_temperature(snapshot)

        running = [agent for agent in snapshot.agents if agent.running]
        self.ag_count_lbl.setText(f"{len(running)} 个运行中")
        hide_offline = bool(self.cfg["window"].get("hide_offline_agents", False))
        display = running if hide_offline else snapshot.agents
        self._render_agents(display[:6])

        temp_part = f" · {snapshot.cpu_temp_c:.1f}°C" if snapshot.cpu_temp_c is not None else ""
        self.comp_sys_lbl.setText(
            f"系统: CPU {snapshot.cpu_percent:.1f}%{temp_part} · 内存 {snapshot.memory_used_gb:.1f}G ({snapshot.memory_percent:.0f}%)"
        )
        if running:
            top = running[0]
            self.comp_ag_lbl.setText(
                f"{top.name}: CPU {top.cpu_percent:.1f}% · {top.memory_mb:.0f}MB ({top.process_count}进程)"
            )
        else:
            self.comp_ag_lbl.setText("Agent: 暂无活跃进程")
        self._request_adjust()

    def _render_temperature(self, snapshot: SystemSnapshot) -> None:
        temp = snapshot.temp
        if temp.value is not None and temp.state == "ok":
            colour = "#f87171" if temp.value >= 80 else ("#fbbf24" if temp.value >= 65 else "#38bdf8")
            self.cpu_temp_lbl.setText(f"{temp.value:.1f}°C")
            self.cpu_temp_lbl.setStyleSheet(f"color: {colour}; font-size: 10px; font-weight: 600;")
            self.cpu_temp_lbl.setToolTip(f"来源：{temp.source}\n{temp.detail}")
            return
        self.cpu_temp_lbl.setText("--°C")
        self.cpu_temp_lbl.setStyleSheet("font-size: 10px;")
        if temp.state == "off":
            tip = "温度读取已关闭（设置 → 温度来源）"
        else:
            tip = (
                f"{temp.detail or '未检测到温度传感器'}\n\n"
                "HWiNFO 需要开启 Shared Memory Support；LHM 需要 WMI。\n"
                "取不到真实传感器时显示 --，不伪造数值。"
            )
        self.cpu_temp_lbl.setToolTip(tip)

    def _render_agents(self, agents: list[AgentMetrics]) -> None:
        order = [agent.id for agent in agents]
        if order != self._agent_order:
            self._agent_order = order
            self._rebuild_agent_rows(agents)
        for agent in agents:
            row = self._agent_rows.get(agent.id)
            if row is None:
                continue
            status_text = (
                "推理中" if agent.status == "active" else ("空闲" if agent.status == "idle" else "未运行")
            )
            status_col = (
                "#22c55e"
                if agent.status == "active"
                else ("#94a3b8" if agent.status == "idle" else "#64748b")
            )
            row["dot"].setStyleSheet(
                f"color: {agent.color if agent.running else '#64748b'}; font-size: 9px;"
            )
            row["name"].setText(agent.name if len(agent.name) <= 12 else agent.name[:11] + "…")
            row["badge"].setText(status_text)
            row["badge"].setStyleSheet(f"color: {status_col}; font-size: 10px; font-weight: 500;")
            if agent.running:
                row["procs"].setText(f"进程 {agent.process_count}")
                row["mem"].setText(f"{agent.memory_mb:.0f} MB · CPU {agent.cpu_percent:.1f}%")
                row["bar"].setValue(min(100, int(round(agent.cpu_percent))))
                row["bar"].setVisible(True)
            else:
                row["procs"].setText("")
                row["mem"].setText("—")
                row["bar"].setVisible(False)

    def _rebuild_agent_rows(self, agents: list[AgentMetrics]) -> None:
        while self.agent_container.count():
            item = self.agent_container.takeAt(0)
            widget = item.widget()
            if widget is not None:
                widget.deleteLater()
        self._agent_rows.clear()

        if not agents:
            empty = QLabel("未检测到运行中的目标 Agent")
            empty.setObjectName("MutedText")
            self.agent_container.addWidget(empty)
            self._request_adjust()
            return

        for agent in agents:
            row = QFrame()
            row.setObjectName("SubCard")
            lay = QVBoxLayout(row)
            lay.setContentsMargins(8, 5, 8, 5)
            lay.setSpacing(3)
            top = QHBoxLayout()
            top.setSpacing(4)
            dot = QLabel("●")
            name_text = agent.name if len(agent.name) <= 12 else agent.name[:11] + "…"
            name = QLabel(name_text)
            name.setStyleSheet("font-size: 11px; font-weight: 600;")
            name.setMinimumWidth(0)
            badge = QLabel("")
            top.addWidget(dot)
            top.addWidget(name)
            top.addWidget(badge)
            top.addStretch()
            lay.addLayout(top)

            sub_widget = QWidget()
            sub = QHBoxLayout(sub_widget)
            sub.setContentsMargins(0, 0, 0, 0)
            sub.setSpacing(6)
            procs = QLabel("")
            procs.setObjectName("MutedText")
            mem = QLabel("")
            mem.setObjectName("MutedText")
            sub.addWidget(procs)
            sub.addStretch()
            sub.addWidget(mem)
            lay.addWidget(sub_widget)

            bar = self._make_bar(agent.color)
            lay.addWidget(bar)
            self.agent_container.addWidget(row)
            self._agent_rows[agent.id] = {
                "frame": row,
                "dot": dot,
                "name": name,
                "badge": badge,
                "procs": procs,
                "mem": mem,
                "bar": bar,
            }
        self._request_adjust()

    @Slot(object)
    def _on_dsh_updated(self, snapshot: DshSnapshot) -> None:
        if not self.show_dsh_panel:
            return
        try:
            self._apply_dsh(snapshot)
        except Exception:
            log.exception("渲染 DSH 数据失败")

    def _apply_dsh(self, snapshot: DshSnapshot) -> None:
        self._last_dsh = snapshot
        if not snapshot.available:
            self.dsh_state_lbl.setText("○ 不可用")
            self.dsh_balance_lbl.setText("余额 --")
            self.dsh_today_lbl.setText("今日 --")
            self.dsh_meta_lbl.setText("TPS --")
            for row in self._task_rows:
                row["frame"].hide()
            self.dsh_note_lbl.setText(snapshot.note or "无数据")
            self.dsh_note_lbl.show()
            self.comp_dsh_lbl.setText(f"DSH: {snapshot.note or '无数据'}")
            self._request_adjust()
            return

        self.dsh_note_lbl.hide()
        if snapshot.generating:
            self.dsh_state_lbl.setText(f"● 生成中 {snapshot.generating_for_s:.1f}s")
            self.dsh_state_lbl.setStyleSheet("color: #22c55e; font-size: 10px; font-weight: 600;")
            self.live_dot.setStyleSheet("color: #22c55e; font-size: 11px;")
        else:
            self.dsh_state_lbl.setText("○ 空闲")
            self.dsh_state_lbl.setStyleSheet("color: #94a3b8; font-size: 10px;")

        self._render_money()
        tps = snapshot.live_tps
        tps_text = f"TPS {tps:.0f}/s" if tps is not None else "TPS --"
        parts = [tps_text]
        if snapshot.ttft_s is not None:
            parts.append(f"首字 {snapshot.ttft_s:.2f}s")
        if snapshot.decode_tps is not None:
            parts.append(f"解码 {snapshot.decode_tps:.0f}/s")
        if snapshot.live_model:
            parts.append(snapshot.live_model)
        self.dsh_meta_lbl.setText(" · ".join(parts))
        self.dsh_meta_lbl.setToolTip(
            f"TPS 为最近 4 步的平均生成速度（输出 token / 步耗时）\n"
            f"最近活跃：{fmt_ago(snapshot.last_activity)}\n"
            f"扫描 {snapshot.scanned_sessions} 个会话 · 用时 {snapshot.scan_ms:.1f} ms"
        )
        self.dsh_task_count_lbl.setText(f"今日 {snapshot.today_tasks} 个 · {snapshot.today_turns} 轮")
        self._render_tasks(snapshot.recent)
        self._request_adjust()

    # ------------------------------------------------------------ money

    def _today_values(self) -> tuple[float | None, float | None, bool]:
        snapshot = self._last_dsh
        billing = self._billing
        balance = billing.balance if billing.ok else None
        if billing.today_cost is not None:
            return balance, billing.today_cost, True
        if snapshot is not None and snapshot.today_cost is not None:
            return balance, snapshot.today_cost, False
        return balance, None, False

    def _apply_rate(self) -> None:
        billing = self._billing
        if not billing.today_cost:
            return
        snapshot = self._last_dsh
        local_today = getattr(snapshot, "today_total", 0) if snapshot is not None else 0
        if local_today > 0:
            self.dsh_mon.blended_override = billing.today_cost / local_today * 1_000_000.0
        else:
            rate = billing.rate_per_million
            if rate:
                self.dsh_mon.blended_override = rate

    def _render_money(self) -> None:
        snapshot = self._last_dsh
        billing = self._billing
        self._apply_rate()
        balance, today, today_is_real = self._today_values()
        self.dsh_balance_lbl.setText(f"余额 {fmt_money(balance)}")
        self.dsh_today_lbl.setText(f"今日 {fmt_money(today, approx=not today_is_real)}")

        tip = []
        if billing.ok:
            tip.append(f"账号余额（{billing.source}）：充值 {fmt_money(billing.balance)}")
            if billing.bonus:
                tip.append(f"赠送余额：{fmt_money(billing.bonus)}")
            if billing.total_costs is not None:
                tip.append(f"累计消费：{fmt_money(billing.total_costs)}")
        else:
            tip.append(f"余额读取失败：{billing.error or '尚未获取'}")
        if billing.today_cost is not None:
            tip.append(f"今日消费（平台统计）：{fmt_money(billing.today_cost)}")
            tip.append(f"今日 token：{billing.today_tokens:,} · 请求 {billing.today_requests} 次")
        elif snapshot is not None:
            tip.append(f"今日消费（按 token×单价折算）：{fmt_money(snapshot.today_cost, approx=True)}")
        if snapshot is not None and snapshot.today_cost is not None:
            tip.append(f"本机折算：{fmt_money(snapshot.today_cost, approx=True)}")
        rate = getattr(self.dsh_mon, "blended_override", None)
        if rate:
            tip.append(f"任务折算单价：¥{rate:.4f}/百万 token（由今日账单反推）")
        if billing.updated_at:
            tip.append(f"账单更新于 {billing.updated_at}{'（缓存）' if billing.stale else ''}")
        text = "\n".join(tip)
        self.dsh_balance_lbl.setToolTip(text)
        self.dsh_today_lbl.setToolTip(text)

        if snapshot is not None:
            comp = [f"DSH 余 {fmt_money(balance)}", f"今日 {fmt_money(today, approx=not today_is_real)}"]
            if snapshot.live_tps is not None:
                comp.append(f"{snapshot.live_tps:.0f} tok/s")
            self.comp_dsh_lbl.setText(" · ".join(comp))

    def _render_tasks(self, tasks: list[DshTask]) -> None:
        for idx, row in enumerate(self._task_rows):
            if idx >= len(tasks):
                row["frame"].hide()
                continue
            task = tasks[idx]
            row["frame"].show()
            title = task.title.strip() or f"任务 {idx + 1}"
            if len(title) > 18:
                title = title[:18] + "…"
            row["name"].setText(title)
            cost_text = (
                fmt_money(task.cost_usd, approx=True)
                if task.cost_usd is not None
                else fmt_tokens(task.tokens_total)
            )
            row["cost"].setText(cost_text)
            live_tag = " · 进行中" if task.live else ""
            row["sub"].setText(
                f"{fmt_ago(task.updated_at)} · {fmt_tokens(task.tokens_total)} tok · {task.steps} 步{live_tag}"
            )
            tip_lines = [title, f"模型：{task.model}", f"输出 token：{task.tokens_out}"]
            if task.workspace:
                tip_lines.append(f"工作区：{task.workspace}")
            row["frame"].setToolTip("\n".join(tip_lines))

    @Slot(object)
    def _on_billing_updated(self, state: BillingState) -> None:
        self._billing = state
        self._apply_rate()
        self._render_money()

    # ------------------------------------------------------------ size

    def _request_adjust(self) -> None:
        if self._adjust_pending:
            return
        self._adjust_pending = True
        QTimer.singleShot(60, self._settle_adjust)

    def _settle_adjust(self) -> None:
        self._adjust_pending = False
        try:
            width = self._base_width()
            self.setFixedWidth(width)
            height = max(80, self.sizeHint().height())
            if height != self.height():
                self.resize(width, height)
            self._clamp_to_screen()
        except Exception:
            log.exception("调整窗口尺寸失败")

    # ------------------------------------------------------------ settings

    def open_settings(self) -> None:
        dialog = SettingsDialog(self.cfg, self)
        self._settings_dlg = dialog
        try:
            if dialog.exec():
                new_cfg = dialog.get_config()
                for section in ("window", "features", "temperature", "dsh", "agents"):
                    if isinstance(new_cfg.get(section), (dict, list)):
                        self.cfg[section] = new_cfg[section]
                save_config(self.cfg)
                self._apply_settings()
        finally:
            self._settings_dlg = None

    def _apply_settings(self) -> None:
        win = self.cfg["window"]
        self._setup_window_flags()
        self._apply_theme_and_opacity()
        self.sys_timer.setInterval(int(win.get("refresh_ms", 500)))
        self._apply_compact_state(bool(win.get("compact", False)))
        self._rebuild_dsh_runtime()
        self.show()
        self._refresh_all()

    def _rebuild_dsh_runtime(self) -> None:
        dsh_cfg = self.cfg.get("dsh", {})
        self.dsh_mon = DshMonitor(
            sessions_dir=str(dsh_cfg.get("sessions_dir", "~/.dsh/sessions")),
            cache_dir=str(dsh_cfg.get("cache_dir", "~/.dsh/storages/session_projcache/sessions")),
            pricing=dsh_cfg.get("pricing") or {},
            recent_tasks=int(dsh_cfg.get("recent_tasks", 3)),
            mask_titles=bool(dsh_cfg.get("mask_task_titles", True)),
            currency=str(dsh_cfg.get("currency", "CNY")),
        )
        interval_ms = max(15000, int(dsh_cfg.get("billing_poll_ms", 60000)))
        self.billing = DshAccountBilling(interval_s=interval_ms / 1000.0)
        self.dsh_mon.blended_override = self.billing.state.rate_per_million
        if dsh_cfg.get("billing_source", "dsh-account") == "none":
            self.billing_timer.stop()
            self._billing = BillingState(error="已关闭账单读取")
        else:
            self.billing_timer.start(interval_ms)

    # ------------------------------------------------------------ drag

    def mousePressEvent(self, event: Any) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self._drag_pos = event.globalPosition().toPoint() - self.frameGeometry().topLeft()
            event.accept()

    def mouseMoveEvent(self, event: Any) -> None:
        if self._drag_pos is not None and event.buttons() & Qt.MouseButton.LeftButton:
            self.move(event.globalPosition().toPoint() - self._drag_pos)
            event.accept()

    def mouseReleaseEvent(self, event: Any) -> None:
        if self._drag_pos is not None:
            self._drag_pos = None
            pos = self.pos()
            self.cfg["window"]["x"] = pos.x()
            self.cfg["window"]["y"] = pos.y()
            save_config(self.cfg)
            event.accept()

    def closeEvent(self, event: Any) -> None:
        if self._quitting:
            event.accept()
            return
        event.ignore()
        self.hide()

    def quit_app(self) -> None:
        if self._quitting:
            return
        self._quitting = True
        try:
            self.sys_mon.close()
        except Exception:
            pass
        pos = self.pos()
        self.cfg["window"]["x"] = pos.x()
        self.cfg["window"]["y"] = pos.y()
        save_config(self.cfg)
        self.tray.hide()
        instance = QApplication.instance()
        if instance is not None:
            instance.quit()
