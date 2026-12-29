# px_catch_account 管理台 · Web 前端（Vue 3 + Vite）

`D:\Allprojects\AI_px_catch_account`（Python 桌面端 `pxb7/gui/studio.py`）对应的Web 管理台。
本版由原来的「原生 JS 单页字符串模板」重构为 **Vite + Vue 3 + Vue Router + Pinia** 的组件化项目，界面与功能与旧版保持一致，支持本机演示（登录服务仍需运行）。

## 技术栈

| 层 | 选型 |
|---|---|
| 视图 | Vue 3.5（`<script setup>` 单文件组件） |
| 构建 / 开发服务器 | Vite 5（`@vitejs/plugin-vue`） |
| 路由 | Vue Router 4（hash 模式，按角色控制路由） |
| 状态 | Pinia 3（单一 `app` store，直接对接旧版存档结构） |
| 样式 | 原生 CSS + CSS 变量（`index.html` 首屏内联脚本提前套用主题，无闪屏） |
| 图表 | 原生 Canvas 2D（`SparkLine.vue`，跟随主题变量重绘） |

## 快速开始

需要 Node.js 24（登录服务使用内置的 `node:sqlite`，无需安装额外依赖）。

```bash
cd D:\Allprojects\AI_px_catch_account_web
npm install
npm run dev        # 开发服务器  http://127.0.0.1:8123
npm run build      # 产物输出到 dist/
npm run preview    # 预览构建产物  http://127.0.0.1:4173
```

也可以直接双击 `start.bat`（首次会自动 `npm install`，随后启动 dev server 并打开浏览器）。

## 管理台登录

- `npm run dev` 和 `npm run preview` 自动加载同源登录服务。初始账号是 `admin` 和 `user`，仅空库初始化。上线前请在「用户管理」修改两个初始密码。无自助注册。
- 管理员可以访问全部页面。普通用户可访问抢号核单，查看密码，点击“成交 / 交易中 / 未成交”后填写操作人、QQ 和说明；其他页面和管理接口仅管理员可用。更改账号或密码会注销该账号全部会话。登录有效期 12 小时。
- 账号、会话和核单修订保存在工作目录的 `.pxb-data/console.sqlite`，可通过 `PXB_DATA_DIR` 指定独立持久目录。请备份并限制目录访问。原有工作台仍使用浏览器本地缓存，共用电脑请使用独立浏览器配置文件。
- 登录服务默认连接 `http://127.0.0.1:8770`，可设置 `PXB_RUNNER_URL` 后重启。首次处理写回 runner 的核单接口；后续状态和其他字段修订按原记录 ID 叠加，管理台共享，不修改订单和支付流水。记录随 runner 原记录显示。
- 核单编辑中的密码只修改本条记录，不会修改网站登录密码或第三方账号。新填写的核单密码加密保存，登录用户可在抢号核单页查看。请妥善备份数据目录内的 `review-password.key`，迁移时与数据库配套恢复。
- 本地可设 `PXB_DEMO=1` 使用独立演示记录，不连接 runner。运行 `node --test server/gateway.test.mjs` 测试权限和核单。
- **不能只部署 dist**。生产环境同时运行 `node server/start.mjs`（默认 127.0.0.1:8780），将同源 `/api/` 反代到该服务。详见 [部署指南](deploy/DEPLOY.md)。

## 目录结构

```
AI_px_catch_account_web/
├─ index.html                 Vite 入口页（首屏主题脚本 / #app 挂载点）
├─ vite.config.js             开发/预览端口、base、构建配置
├─ package.json               scripts 与依赖
├─ start.bat                  Windows 一键启动（npm install + npm run dev）
├─ scripts/stub-api.py        连通性测试用假后端（形状同 pxb7/server/app.py，不碰平台）
├─ deploy/                    Linux 上线资料：DEPLOY.md（完整步骤）、nginx-pxb7.conf、pxb7-runner.service
├─ src/
│  ├─ main.js                 createApp + Pinia + Router、启动前恢复登录状态/主题、订阅状态持久化、探测后端
│  ├─ App.vue                 布局壳：侧边栏导航 / 顶栏（状态胶囊、主题切换、时钟）/ 路由出口 / Toast + Modal 宿主；2s tick
│  ├─ style.css               全部样式（浅色默认 + [data-theme="dark"] 深色）
│  ├─ router/index.js         NAV 路由表（含 meta.label/icon/desc；/alipay → /order 重定向）
│  ├─ stores/app.js           Pinia store：hydrate 初始化、持久化、领域动作、Mock/API 调用、定时 tick
│  ├─ lib/core.js             工具 fmt*/debounce/下载/复制、toast、confirmDialog、localStorage、API 适配、主题
│  ├─ lib/mock.js             默认 config/价目表/账号/商品/事件/日志、hydrate 迁移、离线 mockActions
│  ├─ components/
│  │  ├─ PageHead.vue         页面标题 + 描述 + 右侧操作插槽
│  │  ├─ StatCard.vue         指标小卡（k/v/s）
│  │  ├─ FormField.vue        表单项（label + 插槽 + hint，可 span 2 列）
│  │  ├─ SwitchRow.vue        开关行（v-model:boolean）
│  │  ├─ LogLines.vue         日志行（按级别着色，空态）
│  │  ├─ SparkLine.vue        延迟趋势折线/面积图（canvas 2D，ResizeObserver 自适应）
│  │  ├─ ToastHost.vue        toast 容器（响应式队列）
│  │  └─ ModalHost.vue        确认弹窗宿主（Esc 关闭）
│  └─ views/
│     ├─ OverviewView.vue     工作台
│     ├─ MonitorView.vue      监控
│     ├─ EstimateView.vue     估价
│     ├─ OrderPayView.vue     下单支付（下单 + 支付宝）
│     ├─ AccountsView.vue     账号与登录
│     ├─ DingtalkView.vue     钉钉
│     ├─ LogsView.vue         日志
│     └─ SettingsView.vue     设置
└─ README.md
```

## 页面与功能

| 路由 | 页面 | 主要功能 |
|---|---|---|
| `#/login` | 登录 | 登录管理台，无注册 |
| `#/users` | 用户管理 | 管理员新增普通用户，修改登录账号和密码 |
| `#/review` | 抢号核单 | 查询与统计；普通用户可查看密码并处理待处理状态（成交 / 交易中 / 未成交），管理员可反复编辑核单字段 |
| `#/overview` | 工作台 | 运行概览（6 指标）、实时概况（6 指标）、轮询延迟趋势（canvas，最近 30 轮）、关键配置快照表、最近事件、系统状态开关快照、快捷操作（启动/暂停/恢复监控、模拟下单取链接、一键完整链路、probe 验证、预热会话池） |
| `#/monitor` | 监控 | **监控参数**（游戏ID、登录区、价格上下限、轮询间隔、每页条数、L3 每几轮翻一次、只显示上架、下单利润金额 `order.min_profit`）；**代理池与统计**（就绪席位小卡 + 每个 lane 的代理 IP/延迟；提取接口、会话数、IP 有效期（0=自动解析，按 `time` 参数分钟/秒解析）、抓取方式、启用代理；标题栏右侧轮次/命中/错误/上次耗时/去重统计）；最新上架表；事件流。修改 会话数/IP 有效期/轮询间隔/每页条数 会同步写入 `poll.browser` 与 `poll.interleave` |
| `#/estimate` | 估价 | **手动试算**（输入/填入示例/清空，左侧大字估价 + 右侧逐项明细、未命中提示）；**价目表**（分类：红皮/金皮/刀皮/砖皮/流动资产；列：分类/道具名/单价/组合价；不可二次折扣 ×0.30–1.00 立即生效并提示；导入 JSON / 导出 JSON；新增分类 + 添加道具 / 删除选中 / 筛选 / 保存价目表 / 恢复引擎默认）。数据结构与桌面端 `data/pricebook.json` 相同（`red/gold/knife/weaponSkins/liquid + discounts + liquidBase + brickPremium + combos`） |
| `#/order` | 下单支付 | 顶部状态卡（CK 条数 / 设备指纹 / 收银台链接 / 自动付款）；**赛马会话池**（就绪席位、预热状态两小卡 + 「预热会话池」按钮与状态文字；池大小 1–20、预热超时 5–180 秒、风控重试 0–30000ms、号池（全部 A~E/A~E）、起跑延迟（逗号分隔毫秒）、启用赛马、命中即自动下单；默认固定参数：每号独立代理 · 包赔优先免费 · 首个成功即停）；**收银台与账号**（支付宝账号、支付密码、收银台链接；复制链接 / 保存链接 / 🎲 模拟下单取链接（号池选号·不付款））与**链路日志**两卡同行等高；**订单流水**（导出、待支付行「支付」）。旧 `#/alipay` 路由自动重定向到 `#/order` |
| `#/accounts` | 账号与登录 | 4 张状态卡（总数/可用/冷却中/待登录冻结）；账号池 A~E 卡；**批量预登录 + 账号列表合并卡**：参数条（号池、超时 30–600 秒/账号、跳过已有登录态、启用养号期）+ 操作区「登录」行（⚡ 密码登录（批量·全自动） / ■ 停止 / 刷新状态）与「选中账号」行（－ 删除选中 / 解除冷却 / 🔒 冻结选中 / 🔓 解冻选中 / ♻ 复活重登（登录态过期））+ 账号表（表头全选 + 行勾选；列：池 / 手机号 / 状态 / 说明；状态文案：就绪(剩余 N 天) / 冷却中 / 未登录 / 已冻结；说明列含登录态文件路径与已用天数） |
| `#/dingtalk` | 钉钉 | 成功推送 / 失败推送两张并列卡片，各含 Webhook、加签密钥（password 输入）、启用开关、发送测试按钮（`notify.dingtalk` / `notify.dingtalk_fail`） |
| `#/logs` | 日志 | 级别分段（全部/INFO/WARN/ERROR/OK）、关键字搜索、条数计数、导出 / 复制 / 清空、新日志自动滚到底部 |
| `#/settings` | 设置 | 核单台服务（监听 host / 端口、接口探测）；数据与配置（数据目录、支付宝 profile 目录、导出/导入配置、保存、重置本地数据）；外观（浅色/深色主题分段）；关于 |

## 状态管理与持久化

- **Pinia store `useAppStore`**（`src/stores/app.js`）保存全部业务状态：`runtime / config / accounts / pool / products / events / logs / chainLog / orders / pricebook / alipay / dingLog / chainRunning / orderRunning / warmRunning / loginRunning / _ui`。
- 初始值来自 `hydrate()`（`src/lib/mock.js`）：优先读取 `localStorage['pxb_admin_v1']`（`{ savedAt, state }`），否则写入种子演示数据；并对旧存档做迁移（价目表旧数组 → GUI 结构；`poll.fetch_mode` 兼容；`lanes` 补默认；`_ui.loginSkip/loginTimeout` 补默认；账号展示字段 `loginAgeDays/riskCount` 兜底；赛马三个默认参 fixed 为 true 等）。
- 改动即保存：`main.js` 里 `store.$subscribe(..., { deep: true })` → 防抖 400ms 调 `store.persist()`；需要立即落盘时用 `store.persistNow()`。
- **主题**：`localStorage['pxb_theme']` + `<html data-theme="light|dark">`，`src/lib/core.js` 的 `applyTheme/setTheme/toggleTheme`；`index.html` 首屏内联脚本提前套用避免闪屏。
- **API 基址**：固定为同源 `/api`，由登录服务转发。

### 领域动作（store）

- 监控：`startMonitor / pauseMonitor / resumeMonitor / stopMonitor / runAction('...') / exec(...)`
- 通用：`addLog / addEvent / afterAction / tick / persist / persistNow`
- 价目表：`addBookItem / deleteBookItems / resetPricebook / importPricebook`
- 账号：`freezeAccounts / unfreezeAccounts / uncooldownAccounts / deleteAccounts / reloginExpired / pwdLogin / loginStop`
- 模拟下单：`simOrder`（页面先 `confirmDialog` 确认）

## API 适配 / 离线 Mock

- `src/lib/core.js`：`http(method, path, body)`、`probe()`（`GET /api/status`，成功即视为后端在线；`api` 响应式对象记录 `online/lastProbe/probing`），`apiBaseGet/apiBaseSet`。
- `store.runAction(action, payload)` 优先真实后端，未连接时降级到 `src/lib/mock.js` 的 `mockActions`（带 160–400ms 模拟延迟，返回 `{ ok, msg, data? }`）。
- **真实接口**：
  - `GET /api/status` —— 每 2 秒 tick 同步 `rounds / hits / seen / paid / errors / orders_count / last_round_ms / paused / running / latency{p50,p95,slots,sessions} / proxy_pool`
  - `POST /api/pause`、`POST /api/resume`、`POST /api/monitor/start`、`POST /api/monitor/stop` —— 监控控制（真改 runner 的 paused/running，watcher 循环据此暂停）
  - `GET /api/config`、`POST /api/config` —— 读写服务器 `config.yaml`（深合并；保存后多数参数需重启 runner 生效；启动带 `--dry-run` 时运行期强制 dry_run=true 不被覆盖）
  - `POST /api/order/{pid}`、`POST /api/pay/{oid}`（订单流水「支付」按钮）
- `store.loadConfig()` / `store.saveConfig()`：连上后端后自动读服务器配置进页面；监控页「💾 保存配置」会 POST 回服务器并写回 config.yaml（离线时只存浏览器 localStorage）。
- 离线时 `store.tick()` 每 2 秒轻量推进 rounds / p50 / latency 等模拟实时数据；**估价/价目表、账号与登录、钉钉设置、模拟下单、预热会话池、probe 等目前仍是本地 Mock**。

## 组件与开发约定

- 页面放 `src/views/*.vue`，路由在 `src/router/index.js` 的 `NAV` 数组里登记（`meta.label/icon/desc` 同时驱动侧边栏与顶栏面包屑）。
- 业务状态只放 store；组件内部只保留临时 UI 状态（试算输入、筛选条件、勾选行等）。
- 复用 `src/style.css` 的现有类名（`.card/.card-head/.btn/.badge/.pill/.grid/.form-grid/.field/.switch-row/.seg/.tbl/.logs/.events/.stat/.hintline` 等）；颜色只使用 CSS 变量，确保浅/深色主题自动适配。
- Toast / 确认弹窗：`core.js` 的 `toast(msg, kind, ms)`、`await confirmDialog(title, text, danger)`，由 `ToastHost.vue`、`ModalHost.vue` 全局渲染。

## 从旧版（原生 JS 单页）迁移对照

| 旧文件 | 新位置 |
|---|---|
| `index.html`（壳 + 4 个 script） | `index.html` + `src/main.js` + `src/App.vue` |
| `assets/core.js`（`window.PXB.util/toast/modal/store/api/theme`） | `src/lib/core.js`（ES Module 导出，toast/confirm 改为响应式 + 宿主组件） |
| `assets/mock.js`（默认数据、`hydrate`、`mock.actions`） | `src/lib/mock.js`（`hydrate()`、`mockActions`、`runMock()`） |
| `assets/views.js`（HTML 字符串视图） | `src/views/*.vue`（SFC 模板 + v-model） |
| `assets/app.js`（手工路由/事件委托/动作分发/定时刷新） | `src/router/index.js`、`src/stores/app.js`、`src/App.vue` |
| `assets/style.css` | `src/style.css`（内容不变，由 `main.js` 引入） |
| `window.PXB.state` / `localStorage['pxb_admin_v1']` | Pinia store（同 key、同结构持久化，旧存档可直接复用） |
| 手工 hash 路由（`#/alipay` 别名归一） | vue-router hash 模式 + `/alipay` 重定向 `/order` |
| canvas `drawSpark` | `src/components/SparkLine.vue`（ResizeObserver + 主题变量监听） |

## 与桌面端 GUI 的对应关系

管理台字段/选项尽量与 `pxb7/gui/studio.py` 保持一致（界面布局按网页风格重排）：

- 监控参数 ← `_tab_monitor`「监控参数」「代理池」「统计」组
- 估价 / 价目表 ← `_tab_estimate` / `valuation/pricebook.py`（`CATEGORIES`、`book_import_json`、`book_export_json`、cannotSecond）
- 下单 / 支付宝 ← `_tab_order`、`_tab_alipay`（赛马预热组、收银台与账号、模拟下单取链接按钮文案）
- 账号与登录 ← `_tab_login`（`cb_login_pool`、`cb_login_skip`、`cb_warm_enabled`、`sp_login_timeout`、各按钮）
- 钉钉 ← `_tab_dingtalk`（成功推送 / 失败推送两组；发送记录与自定义内容按需求未保留）

## 连通性测试（前端 ↔ runner API）

> 服务端通过 HTTP 连 runner 起的 FastAPI（默认 `http://127.0.0.1:8770`）；桌面 GUI（`studio.py`）是本地窗口程序，不提供 HTTP。GUI 与 runner 通过 `config.yaml` / `data/` 共享配置，测试对象应是 runner API。
>
> 开发和预览均经同源登录服务转发，浏览器不直接访问 runner。

### 第 1 步：假后端验证「页面 → 代理 → API」（不碰平台、不下单）

```powershell
# 终端 A：起一个假后端（形状照 pxb7/server/app.py 的 /api/status）
cd D:\Allprojects\AI_px_catch_account_web
python scripts\stub-api.py

# 终端 B：启动前端
npm run dev

# 终端 C：验证
curl.exe -s http://127.0.0.1:8770/api/status
curl.exe -s http://127.0.0.1:8123/api/status   # 走 Vite 代理，应返回同一份 JSON
```

打开 http://127.0.0.1:8123/#/overview：
- 顶栏应显示「后端已连接」；点「暂停监控 / 恢复监控」，再 `curl http://127.0.0.1:8123/api/status` 看 `paused` 跟着变
- 浏览器控制台执行 `await fetch('/api/status').then(r => r.json())` 能拿到 JSON

### 第 2 步：换成真实 runner（先只读）

```powershell
# 终端 A（先停掉假后端）
cd D:\Allprojects\AI_px_catch_account
.\.venv\Scripts\python.exe -m pxb7.runner --config config.yaml --dry-run --headless
```

- 启动日志出现 `核单台: http://127.0.0.1:8770` 后，刷新前端页面；顶栏应变成「后端已连接」
- `curl.exe -s http://127.0.0.1:8770/api/status` 返回 JSON，`rounds` 会随轮询增长
- 页面上暂停 / 恢复监控 → 再 curl 看 `paused` 是否同步
- 测试完 `Ctrl+C` 停掉 runner

### 第 3 步：核对字段契约（已对齐）

`GET /api/status` 现包含：`rounds / hits / seen / paid / errors / orders_count（锁单数）/ last_round_ms / paused / running / latency{p50,p95,slots,sessions} / proxy_pool{...}`；前端 tick 已全部按这些字段同步（`orders` 仍是最近 80 单的列表，旧后端没有 `orders_count` 时前端用 `orders.length` 兜底）。

监控控制：`POST /api/pause`、`POST /api/resume`、`POST /api/monitor/start`、`POST /api/monitor/stop`（watcher 循环 `if board.paused or not board.running: sleep`）。
配置读写：`GET /api/config` 读磁盘 `config.yaml`；`POST /api/config` 深合并写回并更新运行时 cfg（启动带 `--dry-run` 时运行期强制 `dry_run=true`）。保存后在监控页点「↻ 读取服务器」可核对；多数参数需 `systemctl restart pxb7-runner` 生效。

### 第 4 步：上线前注意

- 云端没有桌面 GUI（`--headless`）；`server.host` 保持 `127.0.0.1` 放反向代理后面
- 生产建议 nginx 同源托管 `dist/` + `location /api/ { proxy_pass http://127.0.0.1:8780; proxy_set_header Host $http_host; }`
- 已真实对接：状态轮询、暂停 / 恢复 / 启动 / 停止监控、配置读写、订单支付（`POST /api/pay/{oid}`）、手动下单（`POST /api/order/{pid}`，页面暂无入口）
- 仍为本地 Mock：估价 / 价目表、账号与登录、钉钉设置与测试、模拟下单取链接、一键完整链路、预热会话池、probe、订单流水列表（本地种子数据）
- 不要直接暴露 runner 端口，使用同源登录服务并启用 HTTPS。
