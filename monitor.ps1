# Agent Pulse Windows sampler.
# Emits one JSON line per tick. Node owns CPU/memory; this helper owns the
# Windows-only pieces: CPU temperature (HWiNFO shared memory -> LibreHardwareMonitor
# WMI -> ACPI thermal zone), network deltas, and AI-client process trees.
#
# The HWiNFO path is deliberately parsed from the shared-memory header instead of
# assuming the SDK struct sizes: HWiNFO declares sensor/reading strides in the header.

param(
  [int]$IntervalMs = 1000,
  [string]$RulesPath = '',
  [string]$TempMode = 'auto'
)

$ErrorActionPreference = 'Stop'
try {
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
  $OutputEncoding = [Console]::OutputEncoding
} catch {}

$script:acpiHistory = New-Object System.Collections.ArrayList
$script:acpiMissingUntil = 0.0
$script:lhmMissingUntil = 0.0
$script:netLast = @{}
$script:netFallbackAt = 0.0
$script:netFallbackLast = @{}
$script:procTimes = @{}
$script:procSampleAt = 0.0
$script:lastAgents = @()
$script:procTotal = 0
$script:cpuCount = [Environment]::ProcessorCount
$script:lastRules = @()
$script:lastRulesAt = 0.0

function Get-Utf8Field {
  param([byte[]]$Buffer, [int]$Offset, [int]$Length)
  try {
    return ([Text.Encoding]::UTF8.GetString($Buffer, $Offset, $Length)).Split([char]0)[0].Trim()
  } catch {
    return ''
  }
}

function Get-HwinfoTemp {
  $m = $null
  $v = $null
  try {
    $m = [System.IO.MemoryMappedFiles.MemoryMappedFile]::OpenExisting(
      'Global\HWiNFO_SENS_SM2',
      [System.IO.MemoryMappedFiles.MemoryMappedFileRights]::Read
    )
    $v = $m.CreateViewAccessor(
      0, 0,
      [System.IO.MemoryMappedFiles.MemoryMappedFileAccess]::Read
    )
    $header = New-Object byte[] 48
    [void]$v.ReadArray(0, $header, 0, 48)
    $signature = [BitConverter]::ToUInt32($header, 0)
    if ($signature -ne 0x53695748) { return $null }
    $poll = [BitConverter]::ToInt64($header, 12)
    $age = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - $poll
    if ($age -lt -5 -or $age -gt 15) { return $null }

    $sensorOffset = [BitConverter]::ToUInt32($header, 20)
    $sensorSize = [BitConverter]::ToUInt32($header, 24)
    $sensorCount = [BitConverter]::ToUInt32($header, 28)
    $readingOffset = [BitConverter]::ToUInt32($header, 32)
    $readingSize = [BitConverter]::ToUInt32($header, 36)
    $readingCount = [BitConverter]::ToUInt32($header, 40)
    if ($sensorCount -le 0 -or $readingCount -le 0) { return $null }
    if ($sensorSize -lt 264 -or $readingSize -lt 316) { return $null }
    $end = $readingOffset + $readingCount * $readingSize
    if ($end -le 0 -or $end -gt 33554432) { return $null }

    $buffer = New-Object byte[] $end
    [void]$v.ReadArray(0, $buffer, 0, $end)

    $names = New-Object string[] $sensorCount
    for ($i = 0; $i -lt $sensorCount; $i++) {
      $off = $sensorOffset + $i * $sensorSize
      if ($off + 264 -gt $buffer.Length) { break }
      $names[$i] = Get-Utf8Field $buffer ($off + 136) 128
    }

    $readings = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt $readingCount; $i++) {
      $off = $readingOffset + $i * $readingSize
      if ($off + 292 -gt $buffer.Length) { break }
      $readingType = [BitConverter]::ToInt32($buffer, $off)
      if ($readingType -ne 1) { continue }
      $sensorIndex = [BitConverter]::ToUInt32($buffer, $off + 4)
      $label = Get-Utf8Field $buffer ($off + 140) 128
      if (-not $label) { $label = Get-Utf8Field $buffer ($off + 12) 128 }
      $value = [BitConverter]::ToDouble($buffer, $off + 284)
      if ($value -le -20 -or $value -ge 130) { continue }
      $sensor = ''
      if ($sensorIndex -lt $names.Length) { $sensor = $names[$sensorIndex] }
      [void]$readings.Add([pscustomobject]@{
        sensor = $sensor
        label = $label
        value = [math]::Round($value, 1)
      })
    }
    if ($readings.Count -eq 0) { return $null }

    $preferred = @(
      'cpu (tctl/tdie)', 'cpu package', 'cpu (tctl)', 'core (tctl/tdie)',
      'cpu die (average)', 'ccd1 (tdie)', 'cpu core', 'core max', 'cpu'
    )
    foreach ($wanted in $preferred) {
      foreach ($r in $readings) {
        $low = $r.label.ToLower()
        if ($low.StartsWith($wanted) -and (($r.sensor.ToLower().Contains('cpu')) -or ($low.Contains('cpu')))) {
          return [pscustomobject]@{
            value = $r.value; source = 'HWiNFO'; state = 'ok'; detail = $r.label
          }
        }
      }
    }
    $cpuOnly = @($readings | Where-Object { $_.sensor.ToLower().Contains('cpu') })
    $pool = $readings
    if ($cpuOnly.Count -gt 0) { $pool = $cpuOnly }
    $best = $pool | Sort-Object -Property value -Descending | Select-Object -First 1
    if ($null -eq $best) { return $null }
    return [pscustomobject]@{
      value = $best.value; source = 'HWiNFO'; state = 'ok'; detail = $best.label
    }
  } catch {
    return $null
  } finally {
    if ($null -ne $v) { try { $v.Dispose() } catch {} }
    if ($null -ne $m) { try { $m.Dispose() } catch {} }
  }
}

function Get-LhmScore {
  param([string]$Name)
  $low = $Name.ToLower()
  if ($low.Contains('package')) { return 5 }
  if ($low.Contains('tctl') -or $low.Contains('tdie')) { return 4 }
  if ($low.StartsWith('cpu')) { return 3 }
  if ($low.Contains('core max')) { return 2 }
  if ($low.Contains('core')) { return 1 }
  return 0
}

function Get-LhmTemp {
  $now = [Environment]::TickCount64 / 1000.0
  if ($now -lt $script:lhmMissingUntil) { return $null }
  try {
    $rows = @(Get-CimInstance -Namespace 'root/LibreHardwareMonitor' -ClassName 'Sensor' -ErrorAction Stop |
      Where-Object { $_.SensorType -eq 'Temperature' })
    if ($rows.Count -eq 0) {
      $script:lhmMissingUntil = $now + 30.0
      return $null
    }
    $best = $null
    $bestScore = -1
    foreach ($row in $rows) {
      $name = [string]$row.Name
      $score = Get-LhmScore $name
      if ($score -le 0) { continue }
      $value = [double]$row.Value
      if ($value -le -20 -or $value -ge 130) { continue }
      if ($score -gt $bestScore) {
        $bestScore = $score
        $best = [pscustomobject]@{ value = [math]::Round($value, 1); name = $name }
      }
    }
    if ($null -eq $best) { return $null }
    return [pscustomobject]@{
      value = $best.value; source = 'LibreHardwareMonitor'; state = 'ok'; detail = $best.name
    }
  } catch {
    $script:lhmMissingUntil = $now + 60.0
    return $null
  }
}

function Get-AcpiTemp {
  $now = [Environment]::TickCount64 / 1000.0
  if ($now -lt $script:acpiMissingUntil) { return $null }
  try {
    $rows = @(Get-CimInstance -Namespace 'root/wmi' -ClassName 'MSAcpi_ThermalZoneTemperature' -ErrorAction Stop)
    if ($rows.Count -eq 0) {
      $script:acpiMissingUntil = $now + 30.0
      return $null
    }
    $value = [math]::Round(([double]$rows[0].CurrentTemperature / 10.0) - 273.15, 1)
    if ($value -le -20 -or $value -ge 130) { return $null }
    [void]$script:acpiHistory.Add($value)
    while ($script:acpiHistory.Count -gt 6) { $script:acpiHistory.RemoveAt(0) }
    if ($script:acpiHistory.Count -ge 6) {
      $min = ($script:acpiHistory | Measure-Object -Minimum).Minimum
      $max = ($script:acpiHistory | Measure-Object -Maximum).Maximum
      if (($max - $min) -lt 0.15) {
        return [pscustomobject]@{
          value = $null; source = 'ACPI thermal zone'; state = 'static'
          detail = ('ACPI thermal zone is fixed at {0} C and does not follow load' -f $value)
        }
      }
    }
    return [pscustomobject]@{
      value = $value; source = 'ACPI thermal zone'; state = 'ok'; detail = 'ACPI thermal zone'
    }
  } catch {
    $script:acpiMissingUntil = $now + 60.0
    return $null
  }
}

function Get-Temperature {
  if ($TempMode -eq 'off') {
    return [pscustomobject]@{ value = $null; source = ''; state = 'off'; detail = 'temperature reader disabled' }
  }
  if ($TempMode -eq 'auto' -or $TempMode -eq 'hwinfo') {
    $reading = Get-HwinfoTemp
    if ($null -ne $reading) { return $reading }
    if ($TempMode -eq 'hwinfo') {
      return [pscustomobject]@{
        value = $null; source = 'HWiNFO'; state = 'unavailable'
        detail = 'HWiNFO is running but publishes no readable value; enable Shared Memory Support'
      }
    }
  }
  if ($TempMode -eq 'auto' -or $TempMode -eq 'lhm') {
    $reading = Get-LhmTemp
    if ($null -ne $reading) { return $reading }
    if ($TempMode -eq 'lhm') {
      return [pscustomobject]@{ value = $null; source = 'LibreHardwareMonitor'; state = 'unavailable'; detail = 'LibreHardwareMonitor WMI namespace is not readable' }
    }
  }
  if ($TempMode -eq 'auto' -or $TempMode -eq 'acpi') {
    $reading = Get-AcpiTemp
    if ($null -ne $reading) { return $reading }
    if ($TempMode -eq 'acpi') {
      return [pscustomobject]@{ value = $null; source = 'ACPI thermal zone'; state = 'unavailable'; detail = 'no ACPI thermal zone reading' }
    }
  }
  return [pscustomobject]@{ value = $null; source = ''; state = 'unavailable'; detail = 'no readable CPU temperature sensor' }
}

function Get-NetworkRates {
  try {
    $rows = @(Get-CimInstance -ClassName 'Win32_PerfRawData_Tcpip_NetworkInterface' -ErrorAction Stop)
    if ($rows.Count -gt 0) {
      $rx = 0.0
      $tx = 0.0
      $nowTs = 0L
      foreach ($row in $rows) {
        $name = [string]$row.Name
        $low = $name.ToLower()
        if ($low.Contains('loopback') -or $low.Contains('isatap') -or $low.Contains('teredo') -or $low.Contains('pseudo')) {
          continue
        }
        $ts = [int64]$row.Timestamp_Sys100NS
        if ($ts -le 0) { continue }
        $prev = $script:netLast[$name]
        if ($null -ne $prev -and $ts -gt $prev.ts) {
          $elapsed = ($ts - $prev.ts) / 10000000.0
          if ($elapsed -gt 0) {
            $rx += [math]::Max(0.0, ([double]$row.BytesReceivedPersec - $prev.rx) / $elapsed)
            $tx += [math]::Max(0.0, ([double]$row.BytesSentPersec - $prev.tx) / $elapsed)
          }
        }
        $script:netLast[$name] = @{ rx = [double]$row.BytesReceivedPersec; tx = [double]$row.BytesSentPersec; ts = $ts }
        $nowTs = $ts
      }
      if ($nowTs -gt 0) {
        return [pscustomobject]@{ up = [math]::Round($tx, 0); down = [math]::Round($rx, 0) }
      }
    }
  } catch {}

  # Fallback for systems without the TCP/IP raw counters.
  try {
    $now = [Environment]::TickCount64 / 1000.0
    $rows = @(Get-NetAdapterStatistics -ErrorAction Stop)
    $rx = 0.0
    $tx = 0.0
    foreach ($row in $rows) {
      $name = [string]$row.Name
      if ($name.ToLower().Contains('loopback')) { continue }
      $prev = $script:netFallbackLast[$name]
      if ($null -ne $prev -and $now -gt $prev.at) {
        $elapsed = $now - $prev.at
        if ($elapsed -gt 0) {
          $rx += [math]::Max(0.0, ([double]$row.ReceivedBytes - $prev.rx) / $elapsed)
          $tx += [math]::Max(0.0, ([double]$row.SentBytes - $prev.tx) / $elapsed)
        }
      }
      $script:netFallbackLast[$name] = @{ rx = [double]$row.ReceivedBytes; tx = [double]$row.SentBytes; at = $now }
    }
    return [pscustomobject]@{ up = [math]::Round($tx, 0); down = [math]::Round($rx, 0) }
  } catch {
    return [pscustomobject]@{ up = 0; down = 0 }
  }
}

function Read-Rules {
  if (-not $RulesPath -or -not (Test-Path -LiteralPath $RulesPath)) { return @() }
  try {
    $raw = Get-Content -LiteralPath $RulesPath -Raw -Encoding UTF8
    if (-not $raw) { return @() }
    $parsed = $raw | ConvertFrom-Json
    if ($null -eq $parsed) { return @() }
    return @($parsed)
  } catch {
    return @()
  }
}

function Get-AgentSnapshot {
  $rules = Read-Rules
  $nowMs = [double][Environment]::TickCount64
  $elapsed = $nowMs - $script:procSampleAt
  $script:procSampleAt = $nowMs

  try {
    $procs = @(Get-CimInstance -ClassName 'Win32_Process' -ErrorAction Stop)
  } catch {
    return [pscustomobject]@{ agents = @(); total = 0 }
  }

  $byId = @{}
  $children = @{}
  $seen = @{}
  foreach ($p in $procs) {
    $pidValue = [int]$p.ProcessId
    $byId[$pidValue] = $p
    $parent = [int]$p.ParentProcessId
    if (-not $children.ContainsKey($parent)) { $children[$parent] = New-Object System.Collections.ArrayList }
    [void]$children[$parent].Add($pidValue)
    $seen[$pidValue] = $true
  }

  # Drop dead pids so the CPU-time table does not grow forever.
  foreach ($key in @($script:procTimes.Keys)) {
    if (-not $seen.ContainsKey($key)) { $script:procTimes.Remove($key) }
  }

  $claimed = @{}
  $agents = New-Object System.Collections.ArrayList
  foreach ($rule in $rules) {
    if ($null -eq $rule) { continue }
    $enabled = $true
    if ($null -ne $rule.enabled) { $enabled = [bool]$rule.enabled }
    if (-not $enabled) { continue }
    $names = @()
    if ($null -ne $rule.processNames) { $names = @($rule.processNames | ForEach-Object { ([string]$_).ToLower() }) }
    $keywords = @()
    if ($null -ne $rule.cmdlineKeywords) { $keywords = @($rule.cmdlineKeywords | ForEach-Object { ([string]$_).ToLower() }) }

    $roots = New-Object System.Collections.ArrayList
    foreach ($p in $procs) {
      $pname = ([string]$p.Name).ToLower()
      $cmd = ''
      if ($null -ne $p.CommandLine) { $cmd = ([string]$p.CommandLine).ToLower() }
      $matched = $false
      if ($names -contains $pname) { $matched = $true }
      if (-not $matched -and $keywords.Count -gt 0) {
        foreach ($kw in $keywords) {
          if ($kw -and $cmd.Contains($kw)) { $matched = $true; break }
        }
      }
      if ($matched) { [void]$roots.Add([int]$p.ProcessId) }
    }

    $tree = @{}
    $stack = New-Object System.Collections.Stack
    foreach ($rootPid in $roots) {
      if (-not $claimed.ContainsKey($rootPid)) { $stack.Push($rootPid) }
    }
    while ($stack.Count -gt 0) {
      $pidValue = [int]$stack.Pop()
      if ($tree.ContainsKey($pidValue) -or $claimed.ContainsKey($pidValue)) { continue }
      $tree[$pidValue] = $true
      if ($children.ContainsKey($pidValue)) {
        foreach ($childPid in $children[$pidValue]) {
          if (-not $tree.ContainsKey($childPid)) { $stack.Push($childPid) }
        }
      }
    }
    foreach ($key in $tree.Keys) { $claimed[$key] = $true }

    $cpuSum = 0.0
    $memSum = 0.0
    $topName = ''
    $topCpu = 0.05
    foreach ($pidValue in $tree.Keys) {
      $p = $byId[$pidValue]
      if ($null -eq $p) { continue }
      $totalTime = [double]$p.KernelModeTime + [double]$p.UserModeTime
      $prev = $script:procTimes[$pidValue]
      $cpu = 0.0
      if ($null -ne $prev -and $elapsed -gt 0) {
        $cpu = (($totalTime - [double]$prev) / ($elapsed * 10000.0)) * 100.0
        if ($cpu -lt 0) { $cpu = 0.0 }
      }
      $script:procTimes[$pidValue] = $totalTime
      $mem = [double]$p.WorkingSetSize / 1048576.0
      $cpuSum += $cpu
      $memSum += $mem
      if ($cpu -gt $topCpu) {
        $topCpu = $cpu
        $topName = [string]$p.Name
      }
    }

    $running = $roots.Count -gt 0
    $status = 'offline'
    if ($running) { if ($cpuSum -ge 1.0) { $status = 'active' } else { $status = 'idle' } }
    [void]$agents.Add([pscustomobject]@{
      id = [string]$rule.id
      name = [string]$rule.name
      color = [string]$rule.color
      running = $running
      processCount = $tree.Count
      cpuPercent = [math]::Round($cpuSum, 1)
      memoryMb = [math]::Round($memSum, 1)
      status = $status
      topProcess = $topName
    })
  }

  $sorted = @($agents | Sort-Object -Property @{ Expression = 'running'; Descending = $true }, @{ Expression = 'cpuPercent'; Descending = $true }, @{ Expression = 'memoryMb'; Descending = $true })
  return [pscustomobject]@{ agents = $sorted; total = $procs.Count }
}

$lastAgents = @()
$procTotal = 0
$tick = 0

while ($true) {
  $tick++
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $temperature = Get-Temperature
  $network = Get-NetworkRates
  if (($tick % 2) -eq 1 -or $lastAgents.Count -eq 0) {
    $scan = Get-AgentSnapshot
    $lastAgents = $scan.agents
    $procTotal = $scan.total
  }
  $payload = [ordered]@{
    ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    temp = $temperature
    net = $network
    agents = $lastAgents
    procTotal = $procTotal
    sampleMs = [math]::Round($sw.Elapsed.TotalMilliseconds, 1)
  }
  try {
    $line = $payload | ConvertTo-Json -Compress -Depth 6
    [Console]::Out.WriteLine($line)
    [Console]::Out.Flush()
  } catch {}
  $sleep = $IntervalMs - [int]$sw.Elapsed.TotalMilliseconds
  if ($sleep -lt 200) { $sleep = 200 }
  Start-Sleep -Milliseconds $sleep
}
