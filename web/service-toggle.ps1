# =============================================================
# 服务开关.ps1 —— 快捷开启 / 关闭「铺位测算」对外服务
#
# 用法：
#   .\服务开关.ps1 start    启动（本地服务 + Cloudflare 隧道）
#   .\服务开关.ps1 stop     关闭（隧道 + 本地服务）
#   .\服务开关.ps1 status   查看状态
#   （也支持中文：启动 / 关闭 / 状态）
#
# 说明：
#   · 本地服务 = node web/app.mjs（监听 127.0.0.1:3000）
#   · 隧道     = web\cloudflared.exe tunnel --url http://localhost:3000
#   · 停止本地服务按端口找进程，不会误杀其他 node
# =============================================================
param([Parameter(Mandatory = $true)][string]$Action)

$Web    = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root   = Split-Path -Parent $Web
$Tunnel = Join-Path $Web 'cloudflared.exe'
$Port   = 3000
$State  = Join-Path $Web 'state'

function Get-ListenPid($port) {
  Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { $_.OwningProcess } | Select-Object -Unique
}

function Read-Invite {
  $cfg = Join-Path $State 'config.json'
  if (Test-Path $cfg) {
    try {
      $j = Get-Content $cfg -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($j.invites -and $j.invites.Count) { return ($j.invites -join ' / ') }
      if ($j.invite) { return $j.invite }
      return '—'
    } catch { '—' }
  } else { '—' }
}

function Start-Service {
  # 1) 本地服务
  $pids = Get-ListenPid $Port
  if ($pids) {
    Write-Host "· 本地服务已在运行（PID $($pids -join ', ')）" -ForegroundColor Green
  } else {
    # 地图 Key 从 User 级环境变量注入（DSH 进程树不继承，须显式取）
    $env:AMAP_API_KEY    = [Environment]::GetEnvironmentVariable('AMAP_API_KEY', 'User')
    $env:TENCENT_MAP_KEY = [Environment]::GetEnvironmentVariable('TENCENT_MAP_KEY', 'User')
    $outLog = Join-Path $State '_service.out.log'
    $errLog = Join-Path $State '_service.err.log'
    Start-Process -FilePath 'node' -ArgumentList 'web/app.mjs' -WorkingDirectory $Root `
      -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog
    Start-Sleep -Seconds 2
    $pids = Get-ListenPid $Port
    if ($pids) {
      Write-Host "· 本地服务已启动（PID $($pids -join ', ')）→ http://127.0.0.1:$Port" -ForegroundColor Green
    } else {
      Write-Host "· 本地服务启动失败，请查看：$errLog" -ForegroundColor Red
    }
  }

  # 2) Cloudflare 隧道（有 config.yml 走命名隧道=固定短域名，否则走快速隧道=随机长地址）
  if (Test-Path $Tunnel) {
    $t = Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue
    if ($t) {
      Write-Host "· 隧道已在运行（PID $($t.Id -join ', ')）" -ForegroundColor Green
    } else {
      $cfgYml = Join-Path $env:USERPROFILE '.cloudflared\config.yml'
      if (Test-Path $cfgYml) {
        Start-Process -FilePath $Tunnel -ArgumentList 'tunnel', 'run', 'site-report' `
          -WindowStyle Hidden -RedirectStandardOutput (Join-Path $State '_tunnel.log') -RedirectStandardError (Join-Path $State '_tunnel.err.log')
        Start-Sleep -Seconds 5
        Write-Host "· 隧道已启动（命名隧道），对外地址：https://yfnet.top" -ForegroundColor Green
      } else {
        $tLog  = Join-Path $State '_tunnel.log'
        $tErr  = Join-Path $State '_tunnel.err.log'
        Start-Process -FilePath $Tunnel -ArgumentList 'tunnel', '--url', "http://localhost:$Port" `
          -WindowStyle Hidden -RedirectStandardOutput $tLog -RedirectStandardError $tErr
        Start-Sleep -Seconds 6
        $url = ''
        foreach ($f in @($tLog, $tErr)) {
          if (Test-Path $f) {
            $m = Select-String -Path $f -Pattern 'https://[a-z0-9\-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($m) { $url = $m.Matches[0].Value; break }
          }
        }
        if ($url) {
          Write-Host "· 隧道已启动（快速隧道），对外地址：$url" -ForegroundColor Green
        } else {
          Write-Host "· 隧道已启动（快速隧道），稍候查看地址：$tLog" -ForegroundColor Yellow
        }
      }
    }
  } else {
    Write-Host "· 未找到 cloudflared.exe：$Tunnel" -ForegroundColor Yellow
  }

  Write-Host "─── 邀请码：$(Read-Invite) ───" -ForegroundColor Cyan
}

function Stop-Service {
  $t = Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue
  if ($t) {
    $t | Stop-Process -Force
    Write-Host "· 隧道已停止" -ForegroundColor Green
  } else {
    Write-Host "· 隧道未在运行" -ForegroundColor Yellow
  }

  $pids = Get-ListenPid $Port
  if ($pids) {
    $pids | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
    Write-Host "· 本地服务已停止（PID $($pids -join ', ')）" -ForegroundColor Green
  } else {
    Write-Host "· 本地服务未在运行" -ForegroundColor Yellow
  }
}

function Show-Status {
  $svc = Get-ListenPid $Port
  $tun = Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue
  Write-Host "─── 服务状态 ───" -ForegroundColor Cyan
  Write-Host ("本地服务(:$Port)：" + $(if ($svc) { "运行中 PID $($svc -join ',')" } else { "未运行" }))
  Write-Host ("Cloudflare 隧道：" + $(if ($tun) { "运行中 PID $($tun.Id -join ',')" } else { "未运行" }))
  Write-Host ("邀请码：" + (Read-Invite))
}

$a = $Action.ToLower()
if ($a -in 'start', '启动', '1') { Start-Service }
elseif ($a -in 'stop', '关闭', '0') { Stop-Service }
elseif ($a -in 'status', '状态') { Show-Status }
else { Write-Host "用法：.\服务开关.ps1 start|stop|status（或 启动|关闭|状态）" -ForegroundColor Red; exit 1 }
