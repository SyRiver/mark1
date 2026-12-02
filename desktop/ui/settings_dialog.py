"""Small settings dialog for the desktop companion."""

from __future__ import annotations

import copy
from typing import Any

from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QDoubleSpinBox,
    QFormLayout,
    QLabel,
    QSpinBox,
    QVBoxLayout,
)


class SettingsDialog(QDialog):
    def __init__(self, cfg: dict[str, Any], parent=None) -> None:
        super().__init__(parent)
        self.cfg = copy.deepcopy(cfg)
        self.setWindowTitle("Agent Pulse 设置")
        self.setMinimumWidth(360)

        root = QVBoxLayout(self)
        form = QFormLayout()
        form.setSpacing(8)
        window = self.cfg["window"]
        dsh = self.cfg["dsh"]
        temp = self.cfg["temperature"]

        self.theme = QComboBox()
        self.theme.addItem("深色", "dark")
        self.theme.addItem("浅色", "light")
        self.theme.setCurrentIndex(0 if window.get("theme", "dark") == "dark" else 1)
        form.addRow("主题", self.theme)

        self.refresh = QSpinBox()
        self.refresh.setRange(500, 5000)
        self.refresh.setSingleStep(100)
        self.refresh.setSuffix(" ms")
        self.refresh.setValue(int(window.get("refresh_ms", 500)))
        form.addRow("刷新间隔", self.refresh)

        self.opacity = QDoubleSpinBox()
        self.opacity.setRange(0.5, 1.0)
        self.opacity.setSingleStep(0.02)
        self.opacity.setDecimals(2)
        self.opacity.setValue(float(window.get("opacity", 0.92)))
        form.addRow("不透明度", self.opacity)

        self.always_on_top = QCheckBox("始终置顶")
        self.always_on_top.setChecked(bool(window.get("always_on_top", True)))
        form.addRow("", self.always_on_top)

        self.hide_offline = QCheckBox("隐藏未运行的 Agent")
        self.hide_offline.setChecked(bool(window.get("hide_offline_agents", False)))
        form.addRow("", self.hide_offline)

        self.temp_mode = QComboBox()
        for label, value in (
            ("自动（HWiNFO → LHM → ACPI）", "auto"),
            ("HWiNFO 共享内存", "hwinfo"),
            ("LibreHardwareMonitor WMI", "lhm"),
            ("ACPI 温区", "acpi"),
            ("关闭", "off"),
        ):
            self.temp_mode.addItem(label, value)
        index = self.temp_mode.findData(str(temp.get("mode", "auto")))
        self.temp_mode.setCurrentIndex(max(0, index))
        form.addRow("温度来源", self.temp_mode)

        self.billing_source = QComboBox()
        self.billing_source.addItem("DSH 账号（本地登录态）", "dsh-account")
        self.billing_source.addItem("只做 token 折算", "none")
        index = self.billing_source.findData(str(dsh.get("billing_source", "dsh-account")))
        self.billing_source.setCurrentIndex(max(0, index))
        form.addRow("用量来源", self.billing_source)

        self.mask_titles = QCheckBox("任务名脱敏（Task 1/2/3）")
        self.mask_titles.setChecked(bool(dsh.get("mask_task_titles", True)))
        form.addRow("", self.mask_titles)

        root.addLayout(form)
        note = QLabel("配置保存在 %APPDATA%\\AgentPulse\\config.json；不包含任何 API Key 或中转站地址。")
        note.setWordWrap(True)
        note.setStyleSheet("color: #94a3b8; font-size: 10px;")
        root.addWidget(note)

        buttons = QDialogButtonBox(
            QDialogButtonBox.StandardButton.Save | QDialogButtonBox.StandardButton.Cancel
        )
        buttons.accepted.connect(self.accept)
        buttons.rejected.connect(self.reject)
        root.addWidget(buttons)

    def accept(self) -> None:
        self.cfg["window"]["theme"] = self.theme.currentData()
        self.cfg["window"]["refresh_ms"] = int(self.refresh.value())
        self.cfg["window"]["opacity"] = float(self.opacity.value())
        self.cfg["window"]["always_on_top"] = bool(self.always_on_top.isChecked())
        self.cfg["window"]["hide_offline_agents"] = bool(self.hide_offline.isChecked())
        self.cfg["temperature"]["mode"] = self.temp_mode.currentData()
        self.cfg["dsh"]["billing_source"] = self.billing_source.currentData()
        self.cfg["dsh"]["mask_task_titles"] = bool(self.mask_titles.isChecked())
        super().accept()

    def get_config(self) -> dict[str, Any]:
        return self.cfg
