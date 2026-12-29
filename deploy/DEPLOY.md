# Linux 云服务器部署指南（后端 runner + 前端管理台）

这份文档解决一个问题：**把 Windows 上的这套程序搬到 Linux 云服务器上，然后用浏览器打开 Web 管理台来操控它。**

> 先理清一件事：你的程序有两种运行形态，**上云的是 runner（无界面版），不是桌面 GUI**。
>
> | 程序 | 是什么 | 要不要上云 | 说明 |
> |---|---|---|---|
> | `pxb7/gui/studio.py`（桌面 GUI） | Windows 上的 PySide6 窗口程序 | ❌ 不上云 | 只在本机用来改配置、做一次性初始化（抓登录态等） |
> | `pxb7/runner.py`（runner） | 无界面主程序：监控 → 命中 → 下单 → 支付 → 钉钉；**内置 FastAPI 接口** | ✅ 上云 | 用 `--headless` 跑，它就是"后端服务" |
> | Web 管理台（本仓库，`dist/`） | 浏览器打开的页面 | ✅ 上云（nginx 静态托管） | 通过 `/api/*` 跟 runner 对话 |

最终结构（nginx + 管理台登录服务 + runner）：

```
你的浏览器 (手机/电脑)
      │  http://服务器IP或域名/
      ▼
┌─────────────────────── Linux 服务器 ───────────────────────┐
│  nginx (:80/:443)                                          │
│    ├─ /           → /var/www/pxb-web/   （Vue 前端静态文件）  │
│    └─ /api/*      → http://127.0.0.1:8780（登录服务 → runner）│
│                                                            │
│  systemd: pxb7-runner  →  python -m pxb7.runner --headless  │
│       └─ FastAPI 127.0.0.1:8770  +  监控/抢单/支付主循环     │
│       └─ 读写 /opt/pxb7/config.yaml 与 /opt/pxb7/data/      │
└────────────────────────────────────────────────────────────┘
```

> 桌面 GUI 里的每一步"保存配置"其实只是写 `config.yaml`；runner 启动时读这份文件。现在 Web 端已接上 `GET/POST /api/config`：页面加载/进入监控页会自动把服务器 `config.yaml` 读进表单，「💾 保存配置」会深合并写回 `config.yaml`。**多数参数仍需重启 runner 生效**（`systemctl restart pxb7-runner`）；也可以直接改服务器上的 `config.yaml` 再重启。

---

## 0. 准备清单

1. 一台 Linux 云服务器（Ubuntu 22.04 / 24.04 最省事；2 核 4 GB 起步，Playwright Chromium 比较吃内存，1 GB 内存建议先加 swap）。
2. 安全组/防火墙放行 **80**（后面配 HTTPS 再放 443）；**不要放行 8770 和 8780**（只让 nginx 内部访问）。
3. 服务器能访问平台与支付宝的域名（先 `curl -I https://www.pxb7.com` 看通不通）。
4. 本机要能 SSH 到服务器（下文用 `root@SERVER_IP`，非 root 请自行加 `sudo`、换目录属主）。

---

## 1. 本地打包（Windows PowerShell）

### 1.1 打包后端（只要源码 + 数据 + 配置）

```powershell
cd D:\Allprojects\AI_px_catch_account
tar -czf ..\pxb7-backend.tar.gz `
  --exclude=.venv --exclude=dist --exclude=build --exclude=__pycache__ `
  --exclude=.pytest_cache --exclude=logs --exclude=browser-screenshots `
  --exclude=data/studio.pid --exclude=*.pid --exclude=*.log `
  pxb7 data config.yaml requirements.txt pyproject.toml
```

说明：
- `pxb7/` 是全部源码（含 `pxb7/server/static/index.html`，启动时需要）
- `data/` 是登录态、价目表、账号列表等（约 50 MB）；不想全传可只保留 `data/pc_state`、`data/alipay`、`data/pricebook.json`、`data/accounts.json`、`data/account_status.json`、`data/account_pool.json`、`data/account_bindings.json` 等
- `config.yaml` 里有真实密钥（钉钉 token、支付宝密码等），**只走 scp，别放进公开仓库**
- **`data/studio.pid` 是桌面 GUI 的单实例锁文件**：桌面 GUI（`python main.py` / `studio.py`）正在运行时它会一直被独占打开，Windows 上打包会报 `tar: Couldn't open data/studio.pid: Permission denied`。上面的命令已经 `--exclude` 掉它（这个文件本来也不应该传到服务器）；如果还报别的文件被占用，先把桌面 GUI 关掉再打包（`data/` 里还有日志、缓存，GUI 可能正在写）

### 1.2 打包前端

```powershell
cd D:\Allprojects\AI_px_catch_account_web
npm install
npm run build
tar -czf ..\pxb-web.tar.gz -C dist .
tar -czf ..\pxb-login.tar.gz server deploy/pxb-login.service
```

服务器需要 Node.js 24，登录服务不依赖第三方 npm 包。只上传 dist 无法登录。

### 1.3 上传

```powershell
cd D:\Allprojects
scp pxb7-backend.tar.gz pxb-web.tar.gz pxb-login.tar.gz root@SERVER_IP:/tmp/
```

---

## 2. 服务器：装环境

```bash
# 以 Ubuntu 24.04 / root 为例
apt update
apt install -y python3 python3-venv python3-pip nginx curl tar

# 建一个专用运行账号（可选但推荐）
useradd -r -m -d /opt/pxb7 -s /usr/sbin/nologin pxb7
mkdir -p /opt/pxb7 /var/www/pxb-web

# 解压
tar -xzf /tmp/pxb7-backend.tar.gz -C /opt/pxb7
tar -xzf /tmp/pxb-web.tar.gz -C /var/www/pxb-web

# 目录权限（runner 要往 data/ 写文件）
chown -R pxb7:pxb7 /opt/pxb7
chown -R www-data:www-data /var/www/pxb-web
```

### 2.1 安装 Python 依赖 + Playwright 浏览器

```bash
cd /opt/pxb7
python3 -m venv .venv
.venv/bin/pip install -U pip
.venv/bin/pip install -r requirements.txt
# Linux 上第一次必须装 Chromium 以及它缺的系统库（这一步要 root/apt，耗时几分钟）
.venv/bin/python -m playwright install --with-deps chromium
```

> 配置文件里的 `site.browser_channel: chrome` 在 Linux 没有 Chrome 时，代码会自动退回 Playwright 自带的 chromium（见 `pxb7/net/browser.py` 的候选链）；也可以直接把 `browser_channel` 改成 `''` 更干净。

### 2.2 修 config.yaml 里残留的 Windows 绝对路径

Windows 里生成的配置有几条 `D:\Allprojects\...` 路径，Linux 上要换成服务器路径：

```bash
cd /opt/pxb7
python3 - <<'PY'
from pathlib import Path
p = Path('/opt/pxb7/config.yaml')
s = p.read_text(encoding='utf-8')
s = s.replace('D:\\Allprojects\\AI_px_catch_account\\data\\', '/opt/pxb7/data/')
s = s.replace('D:/Allprojects/AI_px_catch_account/data/', '/opt/pxb7/data/')
p.write_text(s, encoding='utf-8')
print('config paths fixed')
PY
grep -n 'D:\\\|D:/' config.yaml || echo 'OK: no windows paths left'
```

同时确认这几项（`nano config.yaml`）：

| 配置项 | 建议值 | 说明 |
|---|---|---|
| `server.host` | `127.0.0.1` | 只让本机 nginx 访问，不直接对公网 |
| `server.port` | `8770` | 与登录服务的 `PXB_RUNNER_URL` 端口保持一致 |
| `order.dry_run` | 首次 `true` | **先只监控不下单**；验证通过后再改 `false` |
| `pay.headless` | `true` | 服务器无显示器 |
| `alipay.pin_source` | `env:ALIPAY_PIN`（推荐） | 把密码放进环境变量，而不是写死在 yaml；见 systemd `EnvironmentFile` |
| `site.browser_channel` | `''`（可选） | 不装 Chrome 就用自带 chromium |

### 2.3 先手动试跑一次

```bash
cd /opt/pxb7
.venv/bin/python -m pxb7.runner --config config.yaml --dry-run --headless
# 看到：核单台: http://127.0.0.1:8770
```

另一个终端确认接口活：

```bash
curl -s http://127.0.0.1:8770/api/status | head -c 300
```

返回一段 JSON（含 `rounds`、`paused`、`latency` 等）就说明 runner 的 API 正常。`Ctrl+C` 停掉，接下来用 systemd 托管。

---

## 2.5 管理台登录服务

先安装 Node.js 24，确认 `/usr/bin/node -v` 可用（安装路径不同时调整 service）。服务代码和数据库都要放在 nginx 静态目录之外：

```bash
mkdir -p /opt/pxb-login
tar -xzf /tmp/pxb-login.tar.gz -C /opt/pxb-login
cp /opt/pxb-login/deploy/pxb-login.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now pxb-login
curl http://127.0.0.1:8780/api/auth/session
```

未登录应返回 `{"user":null}`。服务数据保存在 `/var/lib/pxb-login`，升级时请保留并备份。修改代码后执行 `systemctl restart pxb-login`。首次部署请先在内网更改两个默认密码，配置 HTTPS 后再对外开放。

## 3. nginx：托管前端 + 转发 /api

```bash
cp /opt/pxb7/../...   # 直接把本仓库 deploy/nginx-pxb7.conf 传上来，或用下面的内容新建
nano /etc/nginx/sites-available/pxb7
```

把仓库里 `deploy/nginx-pxb7.conf` 的内容贴进去，**只改 `server_name`**（没域名就写服务器 IP 或 `_`）：

```nginx
server {
    listen 80;
    server_name 你的域名或服务器IP;
    root /var/www/pxb-web;
    index index.html;

    location / { try_files $uri $uri/ /index.html; }

    location /api/ {
        proxy_pass http://127.0.0.1:8780;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 180s;
    }
}
```

启用并检查：

```bash
ln -sf /etc/nginx/sites-available/pxb7 /etc/nginx/sites-enabled/pxb7
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
```

未登录时经 nginx 访问 `/api/status` 应返回 401。页面登录后管理员可访问全部功能；普通用户可访问抢号核单，查看密码并处理待处理状态。

---

## 4. systemd：开机自启 + 崩溃自动拉起

```bash
cp /path/to/deploy/pxb7-runner.service /etc/systemd/system/pxb7-runner.service
```

检查 `deploy/pxb7-runner.service` 里的：

- `User=pxb7` / `Group=pxb7`（如果你没建 pxb7 用户，改成 `root` 或 `ubuntu`）
- `WorkingDirectory=/opt/pxb7`
- `ExecStart=/opt/pxb7/.venv/bin/python -m pxb7.runner --config /opt/pxb7/config.yaml --headless`
  - 首次保留 `--dry-run`，确认没问题后删掉 `--dry-run` 再 `systemctl restart pxb7-runner`
- 支付宝密码等：`/etc/pxb7.env`（`chmod 600`）里写 `ALIPAY_PIN=xxxxxx`

```bash
systemctl daemon-reload
systemctl enable --now pxb7-runner
systemctl status pxb7-runner --no-pager
journalctl -u pxb7-runner -f        # 看实时日志
```

---

## 5. 安全（上线前必做）

1. **只暴露 80/443**：`ufw allow 80/tcp; ufw allow 443/tcp; ufw enable`；云安全组同理，别开 8770 和 8780。
2. **给 Web 加 Basic Auth**（`/api/pay/{order_id}` 会真扣钱，`/api/order` 会真下单）：
   ```bash
   apt install -y apache2-utils
   htpasswd -c /etc/nginx/.htpasswd-pxb7 admin
   ```
   然后在 nginx 的 `server{}` 里打开 `auth_basic` / `auth_basic_user_file` 两行，`nginx -t && systemctl reload nginx`。
3. **HTTPS**：有域名的话 `apt install -y certbot python3-certbot-nginx && certbot --nginx -d 你的域名`（可选但强烈建议）。
4. `config.yaml` 里有钉钉 token、支付宝账号密码等明文；服务器权限收紧（`chmod 600 config.yaml`），别提交到公开仓库。
5. 首次上线把 `order.dry_run: true` 跑一阵子，确认监控数据正常后再改 `false`。

---

## 6. 打开页面验证

浏览器访问 `http://服务器IP/`：

1. 顶栏第二个胶囊应显示 **「后端已连接」**（不是「离线演示」）
2. 工作台：轮询次数 / 命中 / 已支付 / 延迟 p50 每 2 秒刷新，数字应与 `curl http://127.0.0.1:8770/api/status` 一致
3. 点「暂停监控 / 恢复监控」，`curl -s http://127.0.0.1:8770/api/status | grep paused` 应跟着变
4. 订单流水里「待支付」订单的「支付」按钮会调 `POST /api/pay/{order_id}`（真实扣款）
5. 桌面 GUI 该用的地方：本地继续用 `studio.py` 改配置、做初始化登录（见下节说明）

---

## 7. 现在这个 Web 端到底能"操控"什么？

**最小闭环已接通**（2026-12 更新）：状态轮询字段对齐、监控启停、配置读写都已经落到真实接口：

| Web 页面上的操作 | 是否真的发给服务器 | 说明 |
|---|---|---|
| 顶部「后端已连接」探测、状态数字轮询 | ✅ | `GET /api/status`：`rounds / hits / seen / paid / errors / orders_count / last_round_ms / paused / running / latency / proxy_pool` |
| 暂停 / 恢复监控 | ✅ | `POST /api/pause`、`POST /api/resume` |
| 启动 / 停止监控 | ✅ | `POST /api/monitor/start`、`POST /api/monitor/stop`（watcher 按 `board.running/paused` 暂停轮询） |
| 监控页改参数并「保存配置」 | ✅ | `POST /api/config` 深合并写回 `config.yaml`（`restart_required`：多数参数重启 runner 生效）；进入监控页 / 连接成功自动 `GET /api/config` 读回 |
| 监控页「↻ 读取服务器」 | ✅ | 重新 `GET /api/config` |
| 订单流水 →「支付」 | ✅ | `POST /api/pay/{order_id}`（真扣款；订单列表仍是本地种子，慎用） |
| 估价页 / 价目表 / 账号页 / 钉钉页 / 钉钉测试 | ❌ 本地模拟 | 结果只存在浏览器里 |
| 模拟下单取链接、一键完整链路、预热会话池、probe | ❌ 本地模拟 | |

下一步（尚未做）：`/api/accounts/*`（导入/冻结/解冻/预登录/密码登录）、`GET/POST /api/pricebook`、`POST /api/dingtalk/test`、订单列表从服务器取。

---

## 8. 常见问题

| 现象 | 原因与处理 |
|---|---|
| 页面一直「离线演示」 | ① 确认登录服务已启动；② 核对 PXB_RUNNER_URL；③ 检查 runner 是否运行 |
| 打开页面 404 / 白屏 | `dist/` 没放到 `/var/www/pxb-web`，或 nginx root 写错；`ls /var/www/pxb-web/index.html` 应存在 |
| `curl /api/status` 返回数据，但页面仍离线 | 浏览器缓存了旧的 JS；强刷（Ctrl+F5）或在 nginx 里关闭缓存 |
| 启动报"没有可用的浏览器" | 没装 Playwright 浏览器：`.venv/bin/python -m playwright install --with-deps chromium` |
| 登录态失效、WAF 弹挑战 | Windows 上抓的 `data/pc_state/*.json` 可以带走；但设备指纹/环境变了通常要在服务器上重新跑一次初始化登录（`studio.py` 本地做完，把新 `data/` 传上去；或后续在 Web 端做接口） |
| 内存被 Chromium 吃满 / 进程被杀 | 加 swap（`fallocate -l 2G /swapfile` 等），或减少并发（`race.pool_size`、`poll.browser.sessions`） |
| 页面操作"成功"但服务器没动 | 见第 7 节：多数按钮目前是本地 Mock，只有那 5 个接口是真的 |
| 想本机先演练一遍再上云 | 本机测试步骤见主 `README.md` 的「连通性测试」一节（Vite dev 代理 + 可选假后端 `scripts/stub-api.py`） |
