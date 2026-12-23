# 自动部署到 GitHub Pages（给其它 AI 的操作手册）

> 记录时间：2026-12-22  
> 本次目标：https://jasonapp-2025.github.io/EquationSolver/  
> 仓库：https://github.com/JasonAPP-2025/EquationSolver  
> 结论：用 GitHub REST API 创建仓库并开启 Pages，再用 git 推送静态文件；不需要 `gh` CLI，不需要在网页上点任何按钮。

本次实测结果：

- 回归测试 `ALL PASS: 174 assertions`
- 创建仓库 `POST /user/repos` → `201`
- 推送 `main`，commit `fbabfbe`
- 开启 Pages `POST /repos/JasonAPP-2025/EquationSolver/pages` → `201`
- 线上 404 轮询 4 次（约 40 秒）后变为 200
- 无头 Chrome 验证通过：`x = 2`、Service Worker 已接管、无控制台错误

---

## 1. 适用前提

1. 项目是**纯静态站点 / PWA**：
   - 入口 `index.html`、`css/`、`js/`、`icons/`、`manifest.webmanifest`、`sw.js`
   - 全部使用相对路径，这样放在 `/EquationSolver/` 子路径下才能工作
     - `manifest.webmanifest`：`"start_url": "./"`、`"scope": "./"`
     - `js/app.js`：`navigator.serviceWorker.register('./sw.js')`
     - 不能出现 `/js/...`、`/css/...` 这类以 `/` 开头的绝对路径
2. 环境：Windows + PowerShell 5.1 + `git` + `curl.exe` + `node`（跑测试用）
3. GitHub 凭据已经存在于 Windows 凭据管理器，并且 token 有 **`repo`** 权限（创建仓库和 Pages 都需要）：
   - 检查是否有凭据条目：`cmdkey /list | findstr /i "git:https://github.com"`
4. 网络能访问 `github.com`、`api.github.com`、`<owner>.github.io`

> 凭据只放在 PowerShell 变量里使用，**不要打印 token，也不要写进任何文件**。

---

## 2. 目录约定

| 目录 | 用途 | 是否加 `.git` |
|---|---|---|
| `E:\chuxuan\me-test\IPad主屏幕应用-方程求解` | 源码目录 | 否，保持干净 |
| `E:\chuxuan\me-test\github-pages\EquationSolver` | 部署副本（独立 clone） | 是 |
| `%TEMP%\workbuddy\IPad主屏幕应用-方程求解\` | 临时验证脚本 | 否，用完删除 |

---

## 3. 自动部署六步（PowerShell，可直接复制）

### Step 0：回归测试

```powershell
Set-Location "E:\chuxuan\me-test\IPad主屏幕应用-方程求解"
node tests/run_tests.mjs
# 期望：ALL PASS: 174 assertions
```

### Step 1：读取凭据并确认权限（不打印）

```powershell
$cred = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$pass = (($cred -split "`n") | Where-Object { $_ -like "password=*" }) -replace "^password=",""

# 确认登录账号与 scope
curl.exe -sS -D - -o NUL -m 20 -H "Authorization: Bearer $pass" -H "User-Agent: deploy-script" `
  "https://api.github.com/user" | Select-String -Pattern "HTTP/|x-oauth-scopes"

# 再取一次账号名（可选）
curl.exe -sS -m 20 -H "Authorization: Bearer $pass" -H "User-Agent: deploy-script" `
  "https://api.github.com/user"
```

本次实测：`login=JasonAPP-2025`，`x-oauth-scopes: gist, repo, workflow`。

### Step 2：判断仓库是否已存在

```powershell
$env:GIT_TERMINAL_PROMPT = "0"
git ls-remote https://github.com/JasonAPP-2025/EquationSolver.git
# 输出 "Repository not found" → 仓库不存在

curl.exe -sS -o NUL -m 20 -w "web=%{http_code}`n" "https://github.com/JasonAPP-2025/EquationSolver"
# 404 → 还没有这个仓库
```

### Step 3：创建仓库（`POST /user/repos`）

> PowerShell 5.1 里 `curl -d '{"a":"b"}'` 会把双引号吞掉，**必须**把 JSON 写到临时 UTF-8 文件再用 `--data-binary "@文件"`。

```powershell
$body = '{"name":"EquationSolver","private":false,"auto_init":false,"has_issues":true,"description":"Equation solver PWA for iPad home screen"}'
$f = Join-Path $env:TEMP "gh-create.json"
[System.IO.File]::WriteAllText($f, $body, (New-Object System.Text.UTF8Encoding($false)))

curl.exe -sS -m 30 -X POST `
  -H "Authorization: Bearer $pass" `
  -H "User-Agent: deploy-script" `
  -H "Content-Type: application/json" `
  --data-binary "@$f" `
  "https://api.github.com/user/repos"
# 201 → default_branch = main
```

### Step 4：克隆空仓库 → 复制文件 → commit → push

```powershell
$src = "E:\chuxuan\me-test\IPad主屏幕应用-方程求解"
$dst = "E:\chuxuan\me-test\github-pages\EquationSolver"

git clone https://github.com/JasonAPP-2025/EquationSolver.git $dst
Copy-Item "$src\*" $dst -Recurse -Force

Set-Location $dst
git add -A
git commit -m "feat: EquationSolver iPad PWA"
git branch -M main
git push -u origin main
```

本次提交：`fbabfbe feat: EquationSolver iPad PWA`，共 25 个文件。

### Step 5：开启 GitHub Pages（`POST /repos/{owner}/{repo}/pages`）

```powershell
$f = Join-Path $env:TEMP "gh-pages.json"
[System.IO.File]::WriteAllText($f, '{"source":{"branch":"main","path":"/"}}', (New-Object System.Text.UTF8Encoding($false)))

curl.exe -sS -m 30 -X POST `
  -H "Authorization: Bearer $pass" `
  -H "User-Agent: deploy-script" `
  -H "Content-Type: application/json" `
  --data-binary "@$f" `
  "https://api.github.com/repos/JasonAPP-2025/EquationSolver/pages"
# 201 → url = https://jasonapp-2025.github.io/EquationSolver/
```

如果 Pages 已经开启，这一步会返回 `409`，改用同样的 URL 和 body 发 `PUT` 即可。

### Step 6：轮询线上地址并检查关键资源

```powershell
$base = "https://jasonapp-2025.github.io/EquationSolver"
for ($i = 0; $i -lt 20; $i++) {
  $code = curl.exe -sS -o NUL -m 20 -w "%{http_code}" "$base/"
  if ($code -eq "200") { "ready after $($i * 10)s"; break }
  "waiting ($code)"
  Start-Sleep -Seconds 10
}

foreach ($p in @("/", "/sw.js", "/manifest.webmanifest", "/css/app.css", "/js/app.js", "/icons/icon-192.png", "/icons/apple-touch-icon.png")) {
  curl.exe -sS -o NUL -m 20 -w "$p -> %{http_code} %{size_download}`n" ($base + $p)
}
```

本次：`waiting (404)` 4 次后 `ready after 40s`，所有资源 `200`。

> 注意：对带 Service Worker 的 PWA，首页返回 200 只能说明「旧部署还在」，不代表新版本已生效。每次部署后还应检查线上 `sw.js` 是否已经出现本地 `sw.js` 里的 `CACHE` 版本号（例如 `equation-solver-v3`），出现后才算真正发布完成。`deploy-github-pages.ps1` 已内置这个等待逻辑。

---

## 4. 无头 Chrome 验收（推荐）

在 `%TEMP%\workbuddy\IPad主屏幕应用-方程求解\check-live.js` 放验证脚本（临时目录，用完删除），用已有的 `puppeteer-core` 和本机 Chrome：

```javascript
const puppeteer = require("E:/chuxuan/me-test/ipad英语学习/node_modules/puppeteer-core");
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const URL = "https://jasonapp-2025.github.io/EquationSolver/";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: "new",
    args: ["--no-sandbox", "--disable-gpu"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1180, height: 820 });
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });

  await page.goto(URL, { waitUntil: "networkidle2", timeout: 60000 });
  const sw = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return { supported: false };
    const reg = await navigator.serviceWorker.ready;
    return { supported: true, scope: reg.scope, active: !!reg.active };
  });
  await page.reload({ waitUntil: "networkidle2" });
  const cacheNames = await page.evaluate(async () => await caches.keys());
  const swControlled = await page.evaluate(() => !!navigator.serviceWorker.controller);

  await page.type("#formula", "2x+3=7");
  await page.click("#btnSolve");
  await wait(1200);
  const summary = await page.$eval("#summary", (el) => el.innerText.trim());
  const title = await page.title();
  const brand = await page.evaluate(() => {
    const el = document.querySelector(".brand-ver");
    return el ? el.textContent.trim() : "";
  });

  console.log(JSON.stringify({ title, brand, sw, swControlled, cacheNames, summary, errors }, null, 2));
  await browser.close();
})().catch((e) => { console.error("CHECK FAILED", e.message); process.exit(1); });
```

本次输出：

```json
{
  "title": "方程求解 - 分步求解器",
  "brand": "v1.2 · 2026-12-22",
  "sw": {
    "supported": true,
    "scope": "https://jasonapp-2025.github.io/EquationSolver/",
    "active": true
  },
  "swControlled": true,
  "cacheNames": ["equation-solver-v2"],
  "summary": "x = 2",
  "errors": []
}
```

---

## 5. 常见坑与错误处理

| 现象 | 原因 | 处理 |
|---|---|---|
| `POST` 返回 400 / JSON 解析失败 | PowerShell 吞掉 `-d` 里的双引号 | JSON 写临时 UTF-8 文件，`--data-binary "@文件"` |
| `POST /user/repos` 返回 422 | 仓库已存在 | 跳过创建，直接 clone / push |
| `POST /pages` 返回 409 | Pages 已开启 | 用 `PUT` 同一地址、同一 body 更新 source |
| 开启 Pages 后前几十秒一直 404 | Pages 构建需要时间 | 每 10 秒轮询，本次约 40 秒，可等到 2 分钟 |
| 首页已 200，但 iPad 打开还是旧版 | Pages 还在发布旧部署，或 SW 缓存了旧版本 | 轮询线上 `sw.js` 是否出现新 `CACHE` 版本号；同时确认本地 `sw.js` 与 `brand-ver` 已递增 |
| 线上子路径下 JS/CSS 404 | 项目里有 `/js/...` 绝对路径 | 全部改为相对路径，`start_url`/`scope` 设为 `./` |
| 页面中文乱码 | 文件不是 UTF-8 | 用 UTF-8 保存 HTML/JS/CSS |
| 更新后 iPad 还是旧版 | Service Worker 缓存了旧版本 | 同时改 `sw.js` 的 `CACHE`（如 `v2` → `v3`）和 `index.html` 的 `brand-ver` |
| 控制台里中文输出乱码 | PowerShell 5.1 按 GBK 显示 UTF-8 | 只看状态码 / 用 `Get-Content -Encoding UTF8` 读文件 |
| `git ls-remote` 卡住 | git 在等输入账号密码 | 设 `$env:GIT_TERMINAL_PROMPT="0"` |
| `git push` 报 `Recv failure: Connection was reset` | GitHub 网络抖动 | 重试即可；`deploy-github-pages.ps1` 已内置 5 次重试（间隔 5 秒） |
| `git credential fill` 报 `refusing to work with credential missing protocol field` | PowerShell profile 执行了 `chcp 65001`，或管道编码带 BOM | 用 `-NoProfile` 启动，或把控制台代码页临时切到 936 再读凭据；脚本已内置处理 |
| 仓库名大小写不一致 | Pages 路径由仓库名决定 | 必须完全一致：`EquationSolver` → `/EquationSolver/` |

其它注意：

- **不要**把 `.git` 加进源码目录；部署副本单独放 `github-pages\<RepoName>`。
- 验证脚本、临时 JSON 文件放 `%TEMP%`，用完删除；不要落进项目根目录。
- token 只在内存变量中，不要 echo，不要写进文件或提交历史。
- 可以先用 `curl -D -` 查看 `x-oauth-scopes` 确认有 `repo` 权限；只有 `public_repo` 时建议先换权限更高的 token。

---

## 6. 本次部署记录

| 项 | 值 |
|---|---|
| 日期 | 2026-12-22 |
| 仓库 | `JasonAPP-2025/EquationSolver`（公开，默认分支 `main`） |
| 本地部署副本 | `E:\chuxuan\me-test\github-pages\EquationSolver` |
| 提交 | `fbabfbe` |
| 文件数 | 25 |
| Pages 源 | `main`，`/` |
| 线上地址 | https://jasonapp-2025.github.io/EquationSolver/ |
| 回归测试 | `ALL PASS: 174 assertions` |
| 就绪耗时 | 约 40 秒 |
| 无头验收 | 通过（`x = 2`，无错误） |

---

## 7. 可复用脚本

同目录下的 `deploy-github-pages.ps1` 把上面六步做成了参数化脚本：

```powershell
powershell -ExecutionPolicy Bypass -File "E:\chuxuan\me-test\IPad主屏幕应用-方程求解\doc\deploy-github-pages.ps1"
```

参数默认值：

- `-ProjectDir`：项目根目录（默认脚本上一级）
- `-RepoName`：`EquationSolver`
- `-Owner`：`JasonAPP-2025`
- `-DeployRoot`：`E:\chuxuan\me-test\github-pages`
- `-SkipTests`：跳过回归测试

---

## 8. 验收清单

- [ ] 回归测试通过
- [ ] 凭据账号与 `repo` 权限正确
- [ ] 仓库存在且 `main` 分支有代码
- [ ] Pages 源为 `main /`，线上首页 200
- [ ] `sw.js` / `manifest.webmanifest` / `css` / `js` / 图标 全部 200
- [ ] 无头 Chrome：Service Worker `active: true`、`controller` 为 true、缓存名正确
- [ ] 无头 Chrome：核心功能可正常操作（如 `2x+3=7` → `x = 2`）
- [ ] 控制台错误为 0
- [ ] 临时文件已清理
