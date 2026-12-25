<#
.SYNOPSIS
  将纯静态 PWA / 静态站点自动部署到 GitHub Pages。

.DESCRIPTION
  流程与 doc\自动部署-GitHub-Pages.md 一致：
  1. 读取 Windows 凭据管理器中的 github.com git 凭据（不打印 token）
  2. 仓库不存在则通过 GitHub REST API 创建（默认公开、main 分支）
  3. 在 -DeployRoot 下 clone 部署副本，复制项目文件并 commit / push
  4. 通过 API 开启（或更新）GitHub Pages，源为 main / 根目录
  5. 轮询线上地址直到 200

  要求：
  - 项目为纯静态站点，入口 index.html，资源全部使用相对路径
  - 本机已安装 git、curl.exe、node（运行测试用）
  - 凭据 token 具备 repo 权限

.PARAMETER ProjectDir
  项目根目录，默认脚本所在 doc 目录的上一级。

.PARAMETER RepoName
  仓库名，同时决定 Pages 子路径，必须与目标地址大小写一致。默认 EquationSolver。

.PARAMETER Owner
  GitHub 账号 / 组织名，默认 JasonAPP-2025。

.PARAMETER DeployRoot
  部署副本存放的根目录，默认 E:\chuxuan\me-test\github-pages。

.PARAMETER CommitMessage
  有变更时使用的提交说明。

.PARAMETER SkipTests
  跳过 tests\run_tests.mjs 回归测试。

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File doc\deploy-github-pages.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File doc\deploy-github-pages.ps1 -RepoName MySite -Owner JasonAPP-2025
#>
[CmdletBinding()]
param(
  [string]$ProjectDir = "",
  [string]$RepoName = "EquationSolver",
  [string]$Owner = "JasonAPP-2025",
  [string]$DeployRoot = "E:\chuxuan\me-test\github-pages",
  [string]$CommitMessage = "deploy: update site",
  [switch]$SkipTests
)

$ErrorActionPreference = "Stop"

if (-not $ProjectDir) {
  $ProjectDir = Split-Path -Parent $PSScriptRoot
}

# 用户 profile 可能执行 chcp 65001 等命令，导致 PowerShell 5.1 下 git credential fill
# 读不到标准输入（fatal: refusing to work with credential missing protocol field）。
# 检测到尚未以 -NoProfile 运行时，自动用 -NoProfile 重新启动自身并透传参数。
if (-not $env:GH_DEPLOY_NO_PROFILE) {
  $env:GH_DEPLOY_NO_PROFILE = "1"
  $shell = (Get-Process -Id $PID).Path
  $forward = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $PSCommandPath, "-ProjectDir", $ProjectDir)
  if ($RepoName) { $forward += @("-RepoName", $RepoName) }
  if ($Owner) { $forward += @("-Owner", $Owner) }
  if ($DeployRoot) { $forward += @("-DeployRoot", $DeployRoot) }
  if ($CommitMessage) { $forward += @("-CommitMessage", $CommitMessage) }
  if ($SkipTests) { $forward += "-SkipTests" }
  & $shell @forward
  exit $LASTEXITCODE
}

function Write-Step([string]$Message) {
  Write-Host "==> $Message"
}

function Get-GitHubToken {
  # 注意两个本机实测过的坑：
  # 1) PowerShell 5.1 里用管道把文本喂给 git credential fill 不可靠；
  # 2) 控制台代码页为 65001 时，git credential fill 会报
  #    "refusing to work with credential missing protocol field"，切到 936 就正常。
  # 所以这里用 .NET Process 直接写标准输入，并在调用期间临时切换代码页。
  $cpResult = Invoke-Native -FilePath "cmd.exe" -Arguments @("/c", "chcp") -Capture
  $cpText = ($cpResult.Output -join " ")
  $originalCodePage = 0
  if ($cpText -match "(\d+)\s*$") {
    $originalCodePage = [int]$Matches[1]
  }
  $switched = $false
  if ($originalCodePage -and $originalCodePage -ne 936) {
    [void](Invoke-Native -FilePath "cmd.exe" -Arguments @("/c", "chcp 936 >nul") -Capture)
    $switched = $true
  }

  try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "git"
    $psi.Arguments = "credential fill"
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $psi.EnvironmentVariables["GIT_TERMINAL_PROMPT"] = "0"

    $process = [System.Diagnostics.Process]::Start($psi)
    $process.StandardInput.Write("protocol=https`nhost=github.com`n`n")
    $process.StandardInput.Close()
    $output = $process.StandardOutput.ReadToEnd()
    $errorText = $process.StandardError.ReadToEnd()
    $process.WaitForExit()

    if ($process.ExitCode -ne 0) {
      throw "读取 git 凭据失败：$errorText"
    }
  } finally {
    if ($switched) {
      [void](Invoke-Native -FilePath "cmd.exe" -Arguments @("/c", "chcp $originalCodePage >nul") -Capture)
    }
  }

  $pass = (($output -split "`n") | Where-Object { $_ -like "password=*" }) -replace "^password=", ""
  if (-not $pass) {
    throw "未找到 github.com 的 git 凭据（Windows 凭据管理器）"
  }
  return $pass.Trim()
}

# 运行原生命令时临时放宽 ErrorActionPreference，避免 git/curl 的 stderr 被当成终止错误
function Invoke-Native {
  param(
    [string]$FilePath,
    [string[]]$Arguments,
    [switch]$Capture
  )
  $previous = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    if ($Capture) {
      $output = & $FilePath @Arguments 2>&1 | ForEach-Object { "$_" }
      return @{ Code = $LASTEXITCODE; Output = @($output) }
    }
    & $FilePath @Arguments 2>&1 | ForEach-Object { Write-Host $_ }
    return @{ Code = $LASTEXITCODE; Output = @() }
  } finally {
    $ErrorActionPreference = $previous
  }
}

function Invoke-Git {
  param([string[]]$GitArgs, [switch]$Quiet)
  $result = Invoke-Native -FilePath "git" -Arguments $GitArgs -Capture
  if (-not $Quiet) {
    $result.Output | ForEach-Object { Write-Host $_ }
  }
  return $result.Code
}

function Invoke-Api {
  param(
    [string]$Method,
    [string]$Url,
    [string]$Token,
    [string]$JsonBody
  )

  $outFile = [System.IO.Path]::GetTempFileName()
  $bodyFile = $null

  $curlArgs = @(
    "-sS", "-m", "30", "-X", $Method,
    "-H", "Authorization: Bearer $Token",
    "-H", "User-Agent: deploy-script",
    "-o", $outFile,
    "-w", "%{http_code}"
  )

  if ($JsonBody) {
    $bodyFile = [System.IO.Path]::GetTempFileName()
    [System.IO.File]::WriteAllText($bodyFile, $JsonBody, (New-Object System.Text.UTF8Encoding($false)))
    $curlArgs += @("-H", "Content-Type: application/json", "--data-binary", "@$bodyFile")
  }

  $curlArgs += $Url
  $code = "0"
  for ($attempt = 1; $attempt -le 4; $attempt++) {
    $result = Invoke-Native -FilePath "curl.exe" -Arguments $curlArgs -Capture
    $code = $result.Output | Select-Object -Last 1
    if ($code -and $code -ne "0") {
      break
    }
    Write-Host "GitHub API 请求失败（第 $attempt 次），5 秒后重试：$Method $Url"
    Start-Sleep -Seconds 5
  }
  $text = ""
  if (Test-Path -LiteralPath $outFile) {
    $text = [System.IO.File]::ReadAllText($outFile, [System.Text.Encoding]::UTF8)
  }

  Remove-Item -LiteralPath $outFile -Force -ErrorAction SilentlyContinue
  if ($bodyFile) {
    Remove-Item -LiteralPath $bodyFile -Force -ErrorAction SilentlyContinue
  }

  return @{ Code = [int]$code; Text = $text }
}

# ---------------------------------------------------------------- 前置检查

$ProjectDir = (Resolve-Path -LiteralPath $ProjectDir).Path
if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir "index.html"))) {
  throw "ProjectDir 下没有 index.html：$ProjectDir"
}

# ---------------------------------------------------------------- Step 0 测试

if (-not $SkipTests) {
  $testFile = Join-Path $ProjectDir "tests\run_tests.mjs"
  if (Test-Path -LiteralPath $testFile) {
    Write-Step "运行回归测试"
    Push-Location -LiteralPath $ProjectDir
    try {
      $testResult = Invoke-Native -FilePath "node" -Arguments @("tests/run_tests.mjs") -Capture
      $testResult.Output | Select-Object -Last 3 | ForEach-Object { Write-Host $_ }
      if ($testResult.Code -ne 0) {
        throw "回归测试失败（exit $($testResult.Code)）"
      }
    } finally {
      Pop-Location
    }
  } else {
    Write-Host "未找到 tests\run_tests.mjs，跳过回归测试"
  }
}

# ---------------------------------------------------------------- Step 1 凭据

Write-Step "读取 GitHub 凭据"
$token = Get-GitHubToken

$userResp = Invoke-Api -Method "GET" -Url "https://api.github.com/user" -Token $token
if ($userResp.Code -ne 200) {
  throw "GitHub 凭据无效或接口不可用（HTTP $($userResp.Code)）"
}
$me = $userResp.Text | ConvertFrom-Json
Write-Host "登录账号：$($me.login)"

# ---------------------------------------------------------------- Step 2/3 仓库

Write-Step "检查仓库 $Owner/$RepoName"
$repoResp = Invoke-Api -Method "GET" -Url "https://api.github.com/repos/$Owner/$RepoName" -Token $token

if ($repoResp.Code -eq 404) {
  Write-Step "仓库不存在，正在创建"
  $createJson = @{
    name        = $RepoName
    private     = $false
    auto_init   = $false
    has_issues  = $true
    description = "Static PWA deployed from $(Split-Path -Leaf $ProjectDir)"
  } | ConvertTo-Json -Compress

  $createResp = Invoke-Api -Method "POST" -Url "https://api.github.com/user/repos" -Token $token -JsonBody $createJson
  if ($createResp.Code -notin @(201, 422)) {
    throw "创建仓库失败（HTTP $($createResp.Code)）：$($createResp.Text)"
  }
  Write-Host "仓库已创建（HTTP $($createResp.Code)）"
} elseif ($repoResp.Code -eq 200) {
  Write-Host "仓库已存在，直接更新"
} else {
  throw "查询仓库失败（HTTP $($repoResp.Code)）：$($repoResp.Text)"
}

# ---------------------------------------------------------------- Step 4 clone / copy / push

$deployDir = Join-Path $DeployRoot $RepoName
if (-not (Test-Path -LiteralPath $deployDir)) {
  Write-Step "克隆到部署副本：$deployDir"
  New-Item -ItemType Directory -Path $DeployRoot -Force | Out-Null
  $code = Invoke-Git -GitArgs @("clone", "https://github.com/$Owner/$RepoName.git", $deployDir)
  if ($code -ne 0) {
    throw "git clone 失败"
  }
} else {
  Write-Step "更新已有部署副本：$deployDir"
  [void](Invoke-Git -GitArgs @("-C", $deployDir, "fetch", "origin") -Quiet)
  [void](Invoke-Git -GitArgs @("-C", $deployDir, "checkout", "main") -Quiet)
  [void](Invoke-Git -GitArgs @("-C", $deployDir, "pull", "--ff-only", "origin", "main") -Quiet)
}

Write-Step "复制项目文件"
Get-ChildItem -LiteralPath $ProjectDir -Force | Where-Object { $_.Name -ne ".git" } | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination $deployDir -Recurse -Force
}

# 没有 git 身份时补一个本地身份
$email = (Invoke-Native -FilePath "git" -Arguments @("-C", $deployDir, "config", "user.email") -Capture).Output
if (-not $email) {
  [void](Invoke-Git -GitArgs @("-C", $deployDir, "config", "user.email", "1243449667@qq.com") -Quiet)
}
$name = (Invoke-Native -FilePath "git" -Arguments @("-C", $deployDir, "config", "user.name") -Capture).Output
if (-not $name) {
  [void](Invoke-Git -GitArgs @("-C", $deployDir, "config", "user.name", $Owner) -Quiet)
}

[void](Invoke-Git -GitArgs @("-C", $deployDir, "add", "-A") -Quiet)
$changes = (Invoke-Native -FilePath "git" -Arguments @("-C", $deployDir, "status", "--porcelain") -Capture).Output
if ($changes) {
  Write-Step "提交变更"
  $code = Invoke-Git -GitArgs @("-C", $deployDir, "commit", "-m", $CommitMessage)
  if ($code -ne 0) {
    throw "git commit 失败"
  }
} else {
  Write-Host "文件无变更，跳过 commit"
}

Write-Step "推送到 origin main"
$pushOk = $false
for ($attempt = 1; $attempt -le 5; $attempt++) {
  $code = Invoke-Git -GitArgs @("-C", $deployDir, "push", "origin", "main")
  if ($code -eq 0) {
    $pushOk = $true
    break
  }
  Write-Host "git push 失败（第 $attempt 次，网络可能抖动），5 秒后重试..."
  Start-Sleep -Seconds 5
}
if (-not $pushOk) {
  throw "git push 失败（已重试 5 次）"
}

# ---------------------------------------------------------------- Step 5 Pages

Write-Step "确保 GitHub Pages 已开启"
$pagesBody = '{"source":{"branch":"main","path":"/"}}'
$pagesResp = Invoke-Api -Method "GET" -Url "https://api.github.com/repos/$Owner/$RepoName/pages" -Token $token

if ($pagesResp.Code -eq 404) {
  $r = Invoke-Api -Method "POST" -Url "https://api.github.com/repos/$Owner/$RepoName/pages" -Token $token -JsonBody $pagesBody
  if ($r.Code -notin @(201, 409)) {
    throw "开启 Pages 失败（HTTP $($r.Code)）：$($r.Text)"
  }
  Write-Host "Pages 已开启（HTTP $($r.Code)）"
} elseif ($pagesResp.Code -eq 200) {
  $r = Invoke-Api -Method "PUT" -Url "https://api.github.com/repos/$Owner/$RepoName/pages" -Token $token -JsonBody $pagesBody
  if ($r.Code -notin @(200, 204)) {
    throw "更新 Pages 失败（HTTP $($r.Code)）：$($r.Text)"
  }
  Write-Host "Pages 已存在，已确认源为 main /（HTTP $($r.Code)）"
} else {
  throw "查询 Pages 失败（HTTP $($pagesResp.Code)）：$($pagesResp.Text)"
}

# ---------------------------------------------------------------- Step 6 轮询

$url = "https://$($Owner.ToLower()).github.io/$RepoName/"
Write-Step "等待线上地址生效：$url"

# 如果项目带有 Service Worker，先把本地 sw.js 里的 CACHE 版本号取出来；
# 线上首页 200 可能还是旧部署，线上 sw.js 出现新的 CACHE 版本号才算真正更新完成。
$cacheMarker = ""
$swFile = Join-Path $ProjectDir "sw.js"
if (Test-Path -LiteralPath $swFile) {
  $swText = [System.IO.File]::ReadAllText($swFile, [System.Text.Encoding]::UTF8)
  if ($swText -match "(?:const|var)\s+(?:CACHE|CACHE_NAME|CACHE_VERSION)\s*=\s*['""]([^'""]+)['""]") {
    $cacheMarker = $Matches[1]
  }
}
if ($cacheMarker) {
  Write-Host "等待线上 sw.js 出现缓存版本：$cacheMarker"
}

$ready = $false
for ($i = 0; $i -lt 24; $i++) {
  $result = Invoke-Native -FilePath "curl.exe" -Arguments @("-sS", "-o", "NUL", "-m", "20", "-w", "%{http_code}", $url) -Capture
  $code = $result.Output | Select-Object -Last 1
  if ($code -eq "200") {
    if (-not $cacheMarker) {
      $ready = $true
      break
    }
    $swUrl = $url + "sw.js?deploy_check=" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $swResult = Invoke-Native -FilePath "curl.exe" -Arguments @("-sS", "-m", "20", $swUrl) -Capture
    $liveSw = ($swResult.Output -join "`n")
    if ($liveSw -like "*$cacheMarker*") {
      $ready = $true
      break
    }
  }
  Start-Sleep -Seconds 10
}

if (-not $ready) {
  throw "等待超时（约 4 分钟未确认新版本已上线），请稍后手动打开 $url"
}

$hash = (Invoke-Native -FilePath "git" -Arguments @("-C", $deployDir, "rev-parse", "--short", "HEAD") -Capture).Output | Select-Object -Last 1
Write-Host ""
Write-Host "部署完成：$url"
Write-Host "当前提交：$hash"
