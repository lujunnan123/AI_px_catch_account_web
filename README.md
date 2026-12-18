# px_catch_account 管理台（Web 前端）

`D:\Allprojects\AI_px_catch_account` 的管理界面，纯前端、零依赖、无构建步骤。
把桌面端（PySide6）的 7 个模块完整搬到了浏览器，外加「工作台」与「设置」两页。
默认浅色「工作台」皮肤（白底卡片 + 蓝色强调），顶栏一键切深色控制台风。

## 目录结构

```
AI_px_catch_account_web/
├─ index.html            页面骨架（侧边栏 + 顶栏 + 内容区）
├─ start.bat             Windows 一键本地预览（起 8123 静态服务并打开浏览器）
├─ README.md
└─ assets/
   ├─ style.css         设计系统（浅色默认 + [data-theme="dark"] 深色覆盖）
   ├─ core.js           命名空间 / 工具 / toast / modal / 本地存储 / API 适配
   ├─ mock.js           默认配置、种子数据、离线动作模拟
   ├─ views.js          9 个视图的 HTML 渲染
   └─ app.js            路由（hash）、事件委托、动作分发、定时刷新、图表
```

## 打开方式

**直接双击 `index.html`** 就能用（经典 `<script>` 加载，file:// 下也能跑）。

或者用本地静态服务（推荐，避免个别浏览器对 file:// 的限制）：

```powershell
cd D:\Allprojects\AI_px_catch_account_web
python -m http.server 8123 --bind 127.0.0.1
# 浏览器打开 http://127.0.0.1:8123/
```

`start.bat` 会自动做这两步。

## 模块一览

| 路由 | 模块 | 功能 |
|---|---|---|
| `#/overview` | 工作台 | 「运行概览」与「实时概况」两排指标（各 6 张卡）、轮询延迟趋势图、关键配置表、最近事件、系统状态、快捷操作 |
| `#/monitor` | ① 监控 | 监控参数（gameId / 价格上限 ¥ / 时间窗口 / 登录区 / 轮询间隔 / 每页条数 / L3 每几轮翻一次 / 只显示上架 / 命中即自动下单）与代理池与统计（启用代理 / 提取接口 / 会话数 / IP 有效期 / 抓取方式 + 统计行），字段与选项照搬原程序 GUI；最新上架表、事件流 |
| `#/estimate` | ② 估价 | 上：手动试算（大字估价 + 明细）；下：价目表（分类 / 道具名 / 单价 / 组合价，数据为原程序 `pricebook.json` 结构：red / gold / knife / weaponSkins / liquid + discounts）；标题栏右侧：不可二次折扣 ×0.90、导入 JSON、导出 JSON；工具栏：新增分类 / 添加道具 / 删除选中 / 筛选 / 保存价目表 / 恢复引擎默认 |
| `#/order` | ③ 下单支付（下单 + 支付宝合并） | 顶部状态卡（CK/指纹/收银台链接/自动付款）→ 赛马会话池（整宽）→ 收银台与账号（下方按钮：复制链接 / 保存链接 / 🎲 模拟下单取链接（号池选号 · 不付款））→ 链路日志 → 订单流水（最后一卡）。旧 `#/alipay` 自动跳到 `#/order` |
| `#/accounts` | ⑤ 登录 | A~E 账号池概览、**批量预登录 + 账号列表 合并卡**：灰底操作面板（参数条：号池 / 超时 30~600 秒 / 跳过已有登录态 / 启用养号期；操作区按「登录」行：⚡ 密码登录（批量·全自动） / ■ 停止 / 刷新状态 与「选中账号」行：－ 删除选中 / 解除冷却 / 🔒 冻结选中 / 🔓 解冻选中 / ♻ 复活重登（登录态过期）分组，右上角 就绪：N / 总数）+ 账号表（同原 GUI 登录表：勾选框 + 池 / 手机号 / 状态 / 说明；表头全选；状态显示 就绪(剩余 N 天) / 冷却中 / 未登录 / 已冻结） |
| `#/dingtalk` | ⑥ 钉钉 | 两张并列卡片：成功推送（Webhook / 加签密钥 / 启用推送 / 发送测试消息）与失败推送（Webhook / 加签密钥 / 启用失败推送 / 发送失败推送测试），配置键分别为 notify.dingtalk 与 notify.dingtalk_fail |
| `#/logs` | ⑦ 日志 | 级别过滤（全部/INFO/WARN/ERROR/OK）、搜索、导出/复制/清空 |
| `#/settings` | 设置 | 核单台 host/port、后端 API 基址探测、数据目录、配置导入导出、重置本地数据 |

危险操作（协议付款、手动下单、支付订单、模拟下单）都有二次确认弹窗。

## 主题切换

- **顶栏右侧**有一个主题按钮：浅色时显示 `🌙 深色`，深色时显示 `☀️ 浅色`，点一下即切。
- 「设置 → 外观」里也有 `☀️ 浅色 / 🌙 深色` 分段开关。
- 实现：`<html data-theme="light|dark">` + CSS 变量；`localStorage['pxb_theme']` 记忆；
  `index.html` 头部内联脚本在首屏渲染前套用，避免刷新闪一下。
- 延迟趋势图 canvas 跟随主题取色（`--acc` / `--chart-grid` / `--chart-fill`）。

## 数据与状态

- 所有界面状态保存在浏览器 `localStorage` 的 `pxb_admin_v1` 键里，刷新不丢。
- 首次打开使用 `assets/mock.js` 里的种子数据（演示用）。
- 改配置（输入框/开关）会实时写入本地状态并节流持久化；「保存配置」立即落盘。
- 「重置本地数据」清空 localStorage 并回到种子数据，不影响真实的 `config.yaml`。

## 与真实后端对接

页面启动时会探测 `GET /api/status`：探测成功 → 顶栏显示「后端已连接」，状态机与
暂停/恢复/手动下单/手动支付 走真实接口；否则降级为离线演示（Mock）。

对应 `AI_px_catch_account/pxb7/server/app.py` 现有接口：

| 页面动作 | 方法 | 路径 |
|---|---|---|
| 总览/顶栏轮询 | GET | `/api/status` |
| 暂停监控 | POST | `/api/pause` |
| 恢复监控 | POST | `/api/resume` |
| 手动下单 | POST | `/api/order/{product_id}` |
| 手动支付 | POST | `/api/pay/{order_id}` |

其余按钮（保存配置、抓指纹、模拟下单、赛马预热、账号操作、钉钉发送等）在真实后端
里还没有 HTTP 接口，目前走本地模拟。要把它们接实，建议在 FastAPI 里按以下约定补：

```
GET  /api/config                 返回 config.yaml 解析后的 JSON
PUT  /api/config                 保存配置
GET  /api/accounts               账号 + 号池状态
POST /api/accounts/import        导入手机号
POST /api/accounts/{name}/freeze|unfreeze|revive
POST /api/alipay/init_login      初始化登录（+ 收银台链接）
POST /api/alipay/fetch_env       抓指纹
POST /api/alipay/probe           probe 验证
POST /api/alipay/sim_order       模拟下单取链接
POST /api/alipay/pay             协议付款
POST /api/dingtalk/test          发送测试消息
GET  /api/logs?after={ts}        日志增量
GET  /api/events?after={ts}      事件增量
```

前端调用统一走 `assets/core.js` 里的 `PXB.api.http()` 与 `assets/app.js` 的 `dispatch()`，
接入新接口只需在 `dispatch`/`runAction` 的映射表里加一行。

### 把前端挂到现有 runner 上

`pxb7/runner.py` 的 FastAPI app 可以直接挂载这个目录：

```python
from fastapi.staticfiles import StaticFiles

app.mount("/admin", StaticFiles(directory="../AI_px_catch_account_web", html=True), name="admin")
```

然后访问 `http://<host>:8770/admin/`（`server.host` 设为 `0.0.0.0` 时记得加反代/Basic Auth）。
如果前端与后端不同源，在页面「设置 → 后端 API 基址」里填 `http://<host>:8770` 即可
（该值保存在 localStorage 的 `pxb_api_base`）。

## 说明

- 纯静态、无第三方库、无构建；全部图标用 Unicode 字符，字体走系统栈。
- 响应式：≥1300px 四列指标卡，<980px 侧边栏折叠为顶部导航。
- 定时刷新每 2 秒一次；输入框聚焦时只刷新顶栏，不重渲染表单。
- 右侧内容区是独立的纵向滚动容器（`.content`，`overflow-y:auto` + `min-height:0`，滑块 14px 常显）；窗口本身不滚动。切换页面会自动回到顶部。
- 侧栏、事件列表、表格、日志框、弹窗内容超出高度时同样各自带滚动滑块。
