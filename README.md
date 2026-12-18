# px_catch_account 管理台 · Web 前端（Vue 3 + Vite）

`D:\Allprojects\AI_px_catch_account`（Python 桌面端 `pxb7/gui/studio.py`）对应的纯前端管理台。
本版由原来的「原生 JS 单页字符串模板」重构为 **Vite + Vue 3 + Vue Router + Pinia** 的组件化项目，界面与功能与旧版保持一致，离线可用（内置 Mock 数据，直接落 `localStorage`）。

## 技术栈

| 层 | 选型 |
|---|---|
| 视图 | Vue 3.5（`<script setup>` 单文件组件） |
| 构建 / 开发服务器 | Vite 5（`@vitejs/plugin-vue`） |
| 路由 | Vue Router 4（hash 模式，8 个页面） |
| 状态 | Pinia 3（单一 `app` store，直接对接旧版存档结构） |
| 样式 | 原生 CSS + CSS 变量（`index.html` 首屏内联脚本提前套用主题，无闪屏） |
| 图表 | 原生 Canvas 2D（`SparkLine.vue`，跟随主题变量重绘） |

## 快速开始

需要 Node.js ≥ 18（本机已验证 v24）。

```bash
cd D:\Allprojects\AI_px_catch_account_web
npm install
npm run dev        # 开发服务器  http://127.0.0.1:8123
npm run build      # 产物输出到 dist/
npm run preview    # 预览构建产物  http://127.0.0.1:4173
```

也可以直接双击 `start.bat`（首次会自动 `npm install`，随后启动 dev server 并打开浏览器）。

> 重构后需要经由开发服务器或任意静态服务器访问（Vite 模块脚本不能用 `file://` 直接打开）。`dist/` 用相对路径（`base: './'`），可放到后端静态目录或任意子路径下托管。

## 目录结构

```
AI_px_catch_account_web/
├─ index.html                 Vite 入口页（首屏主题脚本 / #app 挂载点）
├─ vite.config.js             开发/预览端口、base、构建配置
├─ package.json               scripts 与依赖
├─ start.bat                  Windows 一键启动（npm install + npm run dev）
├─ src/
│  ├─ main.js                 createApp + Pinia + Router、启动前恢复 API 基址/主题、订阅状态持久化、探测后端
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
| `#/overview` | 工作台 | 运行概览（6 指标）、实时概况（6 指标）、轮询延迟趋势（canvas，最近 30 轮）、关键配置快照表、最近事件、系统状态开关快照、快捷操作（启动/暂停/恢复监控、模拟下单取链接、一键完整链路、probe 验证、预热会话池） |
| `#/monitor` | 监控 | **监控参数**（gameId、价格上限、时间窗口（界面分钟 ↔ 配置秒）、登录区（ANY/QQ/微信/STEAM，空串存 ANY）、轮询间隔、每页条数、L3 每几轮翻一次、只显示上架、命中即自动下单）；**代理池与统计**（就绪席位小卡 + 每个 lane 的代理 IP/延迟；提取接口、会话数、IP 有效期（0=自动解析，按 `time` 参数分钟/秒解析）、抓取方式、启用代理；标题栏右侧轮次/命中/错误/上次耗时/去重统计）；最新上架表；事件流。修改 会话数/IP 有效期/轮询间隔/每页条数 会同步写入 `poll.browser` 与 `poll.interleave` |
| `#/estimate` | 估价 | **手动试算**（输入/填入示例/清空，左侧大字估价 + 右侧逐项明细、未命中提示）；**价目表**（分类：红皮/金皮/刀皮/砖皮/流动资产；列：分类/道具名/单价/组合价；不可二次折扣 ×0.30–1.00 立即生效并提示；导入 JSON / 导出 JSON；新增分类 + 添加道具 / 删除选中 / 筛选 / 保存价目表 / 恢复引擎默认）。数据结构与桌面端 `data/pricebook.json` 相同（`red/gold/knife/weaponSkins/liquid + discounts + liquidBase + brickPremium + combos`） |
| `#/order` | 下单支付 | 顶部状态卡（CK 条数 / 设备指纹 / 收银台链接 / 自动付款）；**赛马会话池**（就绪席位、预热状态两小卡 + 「预热会话池」按钮与状态文字；池大小 1–20、预热超时 5–180 秒、风控重试 0–30000ms、号池（全部 A~E/A~E）、起跑延迟（逗号分隔毫秒）、启用赛马；默认固定参数：每号独立代理 · 包赔优先免费 · 首个成功即停）；**收银台与账号**（支付宝账号、支付密码、收银台链接；复制链接 / 保存链接 / 🎲 模拟下单取链接（号池选号·不付款））与**链路日志**两卡同行等高；**订单流水**（导出、待支付行「支付」）。旧 `#/alipay` 路由自动重定向到 `#/order` |
| `#/accounts` | 账号与登录 | 4 张状态卡（总数/可用/冷却中/待登录冻结）；账号池 A~E 卡；**批量预登录 + 账号列表合并卡**：参数条（号池、超时 30–600 秒/账号、跳过已有登录态、启用养号期）+ 操作区「登录」行（⚡ 密码登录（批量·全自动） / ■ 停止 / 刷新状态）与「选中账号」行（－ 删除选中 / 解除冷却 / 🔒 冻结选中 / 🔓 解冻选中 / ♻ 复活重登（登录态过期））+ 账号表（表头全选 + 行勾选；列：池 / 手机号 / 状态 / 说明；状态文案：就绪(剩余 N 天) / 冷却中 / 未登录 / 已冻结；说明列含登录态文件路径与已用天数） |
| `#/dingtalk` | 钉钉 | 成功推送 / 失败推送两张并列卡片，各含 Webhook、加签密钥（password 输入）、启用开关、发送测试按钮（`notify.dingtalk` / `notify.dingtalk_fail`） |
| `#/logs` | 日志 | 级别分段（全部/INFO/WARN/ERROR/OK）、关键字搜索、条数计数、导出 / 复制 / 清空、新日志自动滚到底部 |
| `#/settings` | 设置 | 核单台服务（监听 host / 端口、API 基址保存与探测）；数据与配置（数据目录、支付宝 profile 目录、导出/导入配置、保存、重置本地数据）；外观（浅色/深色主题分段）；关于 |

## 状态管理与持久化

- **Pinia store `useAppStore`**（`src/stores/app.js`）保存全部业务状态：`runtime / config / accounts / pool / products / events / logs / chainLog / orders / pricebook / alipay / dingLog / chainRunning / orderRunning / warmRunning / loginRunning / _ui`。
- 初始值来自 `hydrate()`（`src/lib/mock.js`）：优先读取 `localStorage['pxb_admin_v1']`（`{ savedAt, state }`），否则写入种子演示数据；并对旧存档做迁移（价目表旧数组 → GUI 结构；`poll.fetch_mode` 兼容；`lanes` 补默认；`_ui.loginSkip/loginTimeout` 补默认；账号展示字段 `loginAgeDays/riskCount` 兜底；赛马三个默认参 fixed 为 true 等）。
- 改动即保存：`main.js` 里 `store.$subscribe(..., { deep: true })` → 防抖 400ms 调 `store.persist()`；需要立即落盘时用 `store.persistNow()`。
- **主题**：`localStorage['pxb_theme']` + `<html data-theme="light|dark">`，`src/lib/core.js` 的 `applyTheme/setTheme/toggleTheme`；`index.html` 首屏内联脚本提前套用避免闪屏。
- **API 基址**：`localStorage['pxb_api_base']`，同 `window.PXB_API_BASE` 兜底。

### 领域动作（store）

- 监控：`startMonitor / pauseMonitor / resumeMonitor / stopMonitor / runAction('...') / exec(...)`
- 通用：`addLog / addEvent / afterAction / tick / persist / persistNow`
- 价目表：`addBookItem / deleteBookItems / resetPricebook / importPricebook`
- 账号：`freezeAccounts / unfreezeAccounts / uncooldownAccounts / deleteAccounts / reloginExpired / pwdLogin / loginStop`
- 模拟下单：`simOrder`（页面先 `confirmDialog` 确认）

## API 适配 / 离线 Mock

- `src/lib/core.js`：`http(method, path, body)`、`probe()`（`GET /api/status`，成功即视为后端在线；`api` 响应式对象记录 `online/lastProbe/probing`），`apiBaseGet/apiBaseSet`。
- `store.runAction(action, payload)` 优先真实后端，未连接或接口不存在时降级到 `src/lib/mock.js` 的 `mockActions`（带 160–400ms 模拟延迟，返回 `{ ok, msg, data? }`）。
- 真实接口：`GET /api/status`（每 2 秒 tick 时同步 rounds/hits/orders/paid/errors/latency/paused/running）、`POST /api/pause`、`POST /api/resume`、`POST /api/order/{pid}`、`POST /api/pay/{oid}`。
- 离线时 `store.tick()` 每 2 秒轻量推进 rounds / p50 / latency 等模拟实时数据。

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
