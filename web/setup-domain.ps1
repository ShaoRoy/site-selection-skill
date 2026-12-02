# =============================================================
# 配置固定域名.ps1 —— 一次性把快速隧道升级为命名隧道，绑定 yfnet.top
#
# 用法：双击运行，或在目录里执行  .\配置固定域名.ps1
# 会打开浏览器登录 Cloudflare，按提示完成授权即可（只需一次）。
# 完成后，「启动服务」给出的对外地址就是固定短域名 https://yfnet.top
# =============================================================
$Web     = Split-Path -Parent $MyInvocation.MyCommand.Path
$Tunnel  = Join-Path $Web 'cloudflared.exe'
$TunName = 'site-report'
$Domain  = 'yfnet.top'
$State   = Join-Path $Web 'state'

if (-not (Test-Path $Tunnel)) { Write-Host "未找到 cloudflared.exe：$Tunnel" -ForegroundColor Red; exit 1 }

# ---- 1) 确保 cloudflared 的配置目录可写 ----
# cloudflared 默认写 ~/.cloudflared，但本机该目录对 cloudflared.exe 不可写
# （会报 mkdir ... Access is denied）。用目录联接（junction）把它指向
# web\.cfhome\.cloudflared，USERPROFILE 本身不变，浏览器也照常。
$CfHome = Join-Path $Web '.cfhome'
$CfDir  = Join-Path $CfHome '.cloudflared'
$Link   = Join-Path $env:USERPROFILE '.cloudflared'
New-Item -ItemType Directory -Path $CfDir -Force | Out-Null
if (Test-Path $Link) {
  $li = Get-Item $Link -Force
  if ($li.LinkType -ne 'Junction') {
    Write-Host "· 原 $Link 不是目录联接（cloudflared 无法写入），替换为联接" -ForegroundColor Yellow
    Remove-Item $Link -Recurse -Force -ErrorAction SilentlyContinue
  }
}
if (-not (Test-Path $Link)) {
  cmd /c "mklink /J `"$Link`" `"$CfDir`"" | Out-Null
}
Write-Host "· cloudflared 配置目录：$Link -> $CfDir" -ForegroundColor DarkGray

# 清掉可能残留的旧证书，避免 cloudflared 拒绝覆盖导致登录直接失败
$certPe = Join-Path $CfDir 'cert.pem'
if (Test-Path $certPe) { Remove-Item $certPe -Force -ErrorAction SilentlyContinue; Write-Host "· 已清除旧证书 cert.pem" -ForegroundColor DarkGray }

# ---- 2) 登录 Cloudflare（后台运行，抓到登录链接后用本机浏览器打开）----
Write-Host "[1/4] 登录 Cloudflare ..." -ForegroundColor Cyan
$loginOut = Join-Path $State '_login.out.log'
$loginErr = Join-Path $State '_login.err.log'
$proc = Start-Process -FilePath $Tunnel -ArgumentList 'tunnel','login' -RedirectStandardOutput $loginOut -RedirectStandardError $loginErr -PassThru -WindowStyle Hidden

$url = ''
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Seconds 1
  foreach ($f in @($loginOut, $loginErr)) {
    if (Test-Path $f) {
      $m = Select-String -Path $f -Pattern 'https://dash\.cloudflare\.com[^\s]*' -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($m) { $url = $m.Matches[0].Value; break }
    }
  }
  if ($url) { break }
  if ($proc.HasExited) { break }
}

if ($url) {
  Write-Host "· 登录链接：$url" -ForegroundColor Cyan
  $qq     = "C:\Program Files\Tencent\QQBrowser\QQBrowser.exe"
  $chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
  if (Test-Path $qq) {
    Start-Process -FilePath $qq -ArgumentList $url
    Write-Host "· 已用 QQBrowser 打开登录页，请在弹出的窗口完成授权" -ForegroundColor Green
  } elseif (Test-Path $chrome) {
    Start-Process -FilePath $chrome -ArgumentList $url
    Write-Host "· 已用 Chrome 打开登录页，请在弹出的窗口完成授权" -ForegroundColor Green
  } else {
    Write-Host "· 未找到浏览器，请手动复制上面的链接到浏览器打开" -ForegroundColor Yellow
  }
} else {
  Write-Host "· 未捕获到登录链接，请查看：$loginErr" -ForegroundColor Yellow
}

if (-not $proc.HasExited) {
  if (-not $url) {
    Write-Host "· 日志末尾（可手动打开链接）：" -ForegroundColor Yellow
    if (Test-Path $loginErr) { Get-Content $loginErr | Select-Object -Last 8 }
  }
  Write-Host "· 等待授权完成（最长 5 分钟）..." -ForegroundColor Cyan
  if (-not $proc.WaitForExit(300000)) {
    Write-Host "· 等待超时，请重新运行" -ForegroundColor Red
    Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    exit 1
  }
}
# 用日志内容判断登录是否成功（Start-Process 的 ExitCode 在重定向流时可能返回空，不可靠）
$loginOk = $false
foreach ($f in @($loginOut, $loginErr)) {
  if (Test-Path $f) {
    $c = Get-Content $f -Raw -ErrorAction SilentlyContinue
    if ($c -match 'successfully logged in') { $loginOk = $true; break }
  }
}
if (-not $loginOk) {
  Write-Host "登录失败，请重试" -ForegroundColor Red
  if (Test-Path $loginErr) { Get-Content $loginErr | Select-Object -Last 6 }
  exit 1
}

# ---- 3) 创建命名隧道 ----
Write-Host "[2/4] 创建命名隧道：$TunName ..." -ForegroundColor Cyan
$out = & $Tunnel tunnel create $TunName
Write-Host $out
$m = [regex]::Match(($out -join "`n"), '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')
$tunId = $m.Value
if (-not $tunId) { Write-Host "未解析到隧道 ID。请手动执行：cloudflared tunnel create $TunName" -ForegroundColor Red; exit 1 }

# ---- 4) 绑定 DNS ----
Write-Host "[3/4] 绑定 DNS：$Domain -> 隧道 $TunName ..." -ForegroundColor Cyan
$ErrorActionPreference = 'SilentlyContinue'
$dnsOut = & $Tunnel tunnel route dns $TunName $Domain 2>&1
$ErrorActionPreference = 'Continue'
if ($dnsOut) { Write-Host $dnsOut }

# ---- 5) 写入配置文件 ----
Write-Host "[4/4] 写入配置文件 ..." -ForegroundColor Cyan
$credFile = Join-Path $CfDir "$tunId.json"
$credFileYaml = $credFile -replace '\\', '/'
$cfg = "tunnel: $tunId`n" +
       "credentials-file: `"$credFileYaml`"`n" +
       "ingress:`n" +
       "  - hostname: $Domain`n" +
       "    service: http://localhost:3000`n" +
       "  - hostname: www.$Domain`n" +
       "    service: http://localhost:3000`n" +
       "  - service: http_status:404`n"
[System.IO.File]::WriteAllText((Join-Path $CfDir 'config.yml'), $cfg, [System.Text.UTF8Encoding]::new($false))

Write-Host ""
Write-Host "完成！以后用「启动服务」启动，对外地址就是固定短域名：https://$Domain" -ForegroundColor Green
