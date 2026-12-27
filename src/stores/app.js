/* ============================================================
   px_catch_account 管理台 · Pinia 应用状态
   - state 直接来自 hydrate()（localStorage 旧存档迁移 / 种子数据）
   - 所有业务动作集中在这里；视图组件只负责绑定与调用
   ============================================================ */
import { defineStore } from 'pinia'
import { hydrate, defaultPricebook, runMock } from '../lib/mock.js'
import { api, http, probe, saveStore, toast, debounce, deepMerge } from '../lib/core.js'

const schedulePersist = debounce(function (store) {
  saveStore({ savedAt: Date.now(), state: store.snapshot() })
}, 400)

const STATE_KEYS = [
  'runtime',
  'config',
  'accounts',
  'pool',
  'products',
  'events',
  'logs',
  'chainLog',
  'orders',
  'pricebook',
  'alipay',
  'dingLog',
  'chainRunning',
  'orderRunning',
  'warmRunning',
  'loginRunning',
  '_ui'
]

export const useAppStore = defineStore('app', {
  state: () => {
    const s = hydrate()
    // 服务器日志只保存在内存里，避免把整份运行日志写入 localStorage。
    s.serverLogs = []
    s.hitRecords = []
    s.logSync = { syncedAt: 0, count: 0, error: '', sig: '' }
    s.loginStatus = {
      running: false, mode: '', total: 0, done: 0, success: 0, failed: 0,
      skipped: 0, missing_password: 0, current: '', message: '', logs: []
    }
    return s
  },

  getters: {
    running: (s) => s.runtime.running && !s.runtime.paused,
    readyCount: (s) => s.accounts.filter(function (a) { return a.status === 'ok' }).length
  },

  actions: {
    /* ---------------- 持久化 ---------------- */
    snapshot() {
      const out = {}
      const self = this
      STATE_KEYS.forEach(function (k) {
        out[k] = self[k]
      })
      return JSON.parse(JSON.stringify(out))
    },
    persist() {
      schedulePersist(this)
    },
    persistNow() {
      saveStore({ savedAt: Date.now(), state: this.snapshot() })
    },

    /* ---------------- 日志 / 事件 ---------------- */
    addLog(level, msg) {
      this.logs.push({ ts: Date.now(), level: level, msg: msg })
      if (this.logs.length > 800) this.logs.splice(0, this.logs.length - 800)
    },
    addEvent(kind, text) {
      this.events.unshift({ ts: Date.now(), kind: kind, text: text })
      if (this.events.length > 200) this.events.length = 200
    },

    /* ---------------- 后端状态 / 日志同步 ---------------- */
    applyControlState(r) {
      if (!r || typeof r !== 'object') return
      if (typeof r.running === 'boolean') this.runtime.running = r.running
      if (typeof r.paused === 'boolean') this.runtime.paused = r.paused
      if (typeof r.run_since === 'number') {
        const sec = Number(r.run_since)
        this.runtime.since = sec > 1e9 ? Math.round(sec * 1000) : 0
      }
    },
    async syncLogs() {
      if (!api.online) return false
      try {
        const j = await http('GET', '/api/logs?limit=500')
        if (!j || typeof j !== 'object' || !Array.isArray(j.logs)) return false
        const rows = j.logs.map(function (l) {
          const raw = Number(l && l.ts)
          return {
            ts: Number.isFinite(raw) ? (raw > 1e12 ? raw : Math.round(raw * 1000)) : Date.now(),
            level: (l && l.level) || 'info',
            msg: String((l && (l.msg || l.text)) || ''),
            kind: (l && l.kind) || ''
          }
        })
        const last = rows.length ? rows[rows.length - 1] : null
        const sig = rows.length + '|' + (rows.length ? rows[0].ts + '|' + last.ts + '|' + last.msg : '')
        if (this.logSync.sig !== sig) {
          this.serverLogs = rows
          this.logSync.sig = sig
        }
        this.logSync.count = rows.length
        this.logSync.syncedAt = Date.now()
        this.logSync.error = ''
        this.applyControlState(j)
        return true
      } catch (e) {
        this.logSync.error = String((e && e.message) || e)
        return false
      }
    },
    async clearLogs() {
      if (api.online) {
        const r = await this.callApi('POST', '/api/logs/clear', {})
        if (!r || r.ok === false) {
          toast('清空服务器日志失败', 'bad', 3200)
          return { ok: false, msg: '清空服务器日志失败' }
        }
        this.serverLogs = []
        this.logSync = { syncedAt: Date.now(), count: 0, error: '', sig: '' }
        toast('日志已清空', 'ok', 2500)
        return { ok: true, msg: '日志已清空' }
      }
      this.logs.length = 0
      this.persist()
      return { ok: true, msg: '日志已清空' }
    },

    /* ---------------- 动作执行（真实后端优先，否则 Mock） ---------------- */
    async callApi(method, path, body) {
      if (!api.online) return null
      api.lastError = ''
      api.lastErrorStatus = 0
      try {
        return await http(method, path, body)
      } catch (e) {
        api.lastError = String((e && e.message) || e)
        api.lastErrorStatus = (e && e.status) || 0
        console.warn('API 调用失败（降级为本地模拟）：', path, e)
        return null
      }
    },
    async runAction(action, payload = {}) {
      try {
        // 线上：监控控制类动作直接打后端（pause/resume 之外，start/stop 也走真实接口）
        const apiMap = {
          pause: ['POST', '/api/pause', '监控已暂停'],
          resume: ['POST', '/api/resume', '监控已恢复'],
          start_monitor: ['POST', '/api/monitor/start', '监控已启动'],
          stop_monitor: ['POST', '/api/monitor/stop', '监控已停止'],
          warm_pool: ['POST', '/api/race/warm', '赛马会话池预热完成'],
          sim_order: ['POST', '/api/sim-order', '模拟下单完成'],
          ding_test: ['POST', '/api/ding/test', '钉钉成功推送测试已发送'],
          ding_test_fail: ['POST', '/api/ding/test-fail', '钉钉失败推送测试已发送']
        }
        if (apiMap[action]) {
          if (!api.online) await probe()
          if (!api.online) {
            return { ok: false, msg: '后端当前离线，无法执行：' + action }
          }
          const isWarm = action === 'warm_pool'
          if (isWarm) this.warmRunning = true
          try {
            const body = (action === 'warm_pool' || action === 'ding_test' || action === 'ding_test_fail') ? (payload || {}) : {}
            const r = await this.callApi(apiMap[action][0], apiMap[action][1], body)
            if (r && typeof r === 'object') {
              api.online = true
              api.lastProbe = Date.now()
              if (r.ok !== false) {
                this.applyControlState(r)
                if (action === 'warm_pool' && typeof r.ready === 'number') {
                  this.runtime.slots = r.ready
                }
                this.syncLogs()
              }
              return Object.assign({ ok: r.ok !== false }, r, { msg: r.msg || apiMap[action][2] })
            }
            api.lastProbe = Date.now()
            if (api.lastErrorStatus) {
              return { ok: false, msg: '后端返回错误：' + api.lastError }
            }
            api.online = false
            return {
              ok: false,
              msg: '后端未响应：' + action + (api.lastError ? '（' + api.lastError + '）' : '')
            }
          } finally {
            if (isWarm) this.warmRunning = false
          }
        }
        if (action === 'manual_order' || action === 'manual_pay') {
          if (!api.online) await probe()
          if (!api.online) return { ok: false, msg: '后端离线，无法执行：' + action }
          let path
          if (action === 'manual_pay') {
            path = '/api/pay/' + encodeURIComponent(payload.oid || '')
            if (payload.payUrl) path += '?pay_url=' + encodeURIComponent(payload.payUrl)
          } else {
            path = '/api/order/' + encodeURIComponent(payload.pid || '')
          }
          const r = await this.callApi('POST', path, {})
          if (r && typeof r === 'object') {
            api.online = true
            api.lastProbe = Date.now()
            this.syncLogs()
            return Object.assign({}, r, {
              ok: r.ok !== false,
              msg: r.msg || r.message || ((r.ok ? (action === 'manual_pay' ? '支付成功' : '下单成功')
                                              : (action === 'manual_pay' ? '支付失败' : '下单失败')))
            })
          }
          api.online = false
          api.lastProbe = Date.now()
          return { ok: false, msg: '后端未响应：' + action }
        }
        return await runMock(this, action, payload)
      } catch (e) {
        return { ok: false, msg: String((e && e.message) || e) }
      }
    },
    afterAction(res, quiet) {
      if (res && res.msg) {
        if (!quiet) toast(res.msg, res.ok === false ? 'bad' : 'ok', 3200)
        this.addLog(res.ok === false ? 'error' : 'ok', res.msg)
        if (res.ok !== false) this.addEvent('order', res.msg)
        this.persist()
      }
      return res
    },
    async exec(action, payload = {}) {
      const res = await this.runAction(action, payload)
      return this.afterAction(res)
    },

    /* ---------------- 监控 ---------------- */
    async startMonitor() {
      const r = await this.runAction('start_monitor')
      return this.afterAction(r)
    },
    async pauseMonitor() {
      const r = await this.runAction('pause')
      return this.afterAction(r)
    },
    async resumeMonitor() {
      const r = await this.runAction('resume')
      return this.afterAction(r)
    },
    async stopMonitor() {
      const r = await this.runAction('stop_monitor')
      return this.afterAction(r)
    },

    /* ---------------- 配置读写（线上从服务器 config.yaml 读 / 写回） ---------------- */
    async loadConfig() {
      if (!api.online) await probe()
      if (!api.online) return false
      const j = await this.callApi('GET', '/api/config')
      if (!j || typeof j !== 'object' || Array.isArray(j)) return false
      this.config = deepMerge(this.config, j)
      if (!this.config.poll || typeof this.config.poll !== 'object') this.config.poll = {}
      this.config.poll.fetch_mode = 'unlimited'
      if (this.config.alipay) {
        this.alipay.cashierUrl = this.config.alipay.cashier_url || ''
      }
      if (this.config.order) {
        if (typeof this.config.order.retry_on_risk !== 'boolean') {
          this.config.order.retry_on_risk = Number(this.config.order.retry_on_risk_ms || 0) > 0
        }
        const ra = Number(this.config.order.retry_on_risk_attempts)
        if (!Number.isFinite(ra) || ra < 1) this.config.order.retry_on_risk_attempts = 1
      }
      this.persist()
      return true
    },
    async saveConfig() {
      if (!api.online) await probe()
      if (this.config.target) this.config.target.game_id = String(this.config.target.game_id ?? '')
      if (!this.config.poll || typeof this.config.poll !== 'object') this.config.poll = {}
      this.config.poll.fetch_mode = 'unlimited'
      this.persistNow()
      if (!api.online) {
        toast('配置已保存到本地（离线模式，服务器未连接）', 'ok')
        return { ok: true, local: true }
      }
      const body = JSON.parse(JSON.stringify(this.config))
      const r = await this.callApi('POST', '/api/config', body)
      if (!r || r.ok === false) {
        toast('保存到服务器失败（仅保存到本地）', 'bad', 3500)
        return { ok: false }
      }
      if (r.config && typeof r.config === 'object' && !Array.isArray(r.config)) {
        this.config = deepMerge(this.config, r.config)
      }
      const msg = r.msg || '配置已保存到服务器'
      this.addLog('info', msg)
      toast(msg, 'ok', 3500)
      this.persist()
      this.syncLogs()
      return r
    },

    /* ---------------- 模拟下单（页面里先弹确认） ---------------- */
    async simOrder() {
      const r = await this.runAction('sim_order')
      if (r && r.ok) {
        const url = String(r.pay_url || '')
        if (url) {
          this.config.alipay.cashier_url = url
          this.alipay.cashierUrl = url
        }
        this.alipay.cashierSavedAt = Date.now()
        this.addEvent('order', url ? '模拟下单拿到收银台链接' : '模拟下单完成')
        this.addLog('ok', url ? '模拟下单完成：收银台链接已回填' : '模拟下单完成')
        toast(r.msg || (url ? '收银台链接已回填' : '模拟下单完成'), 'ok')
        this.tick()
      } else if (r && (r.msg || r.message)) {
        toast(r.msg || r.message, 'bad')
      }
      this.persist()
      return r
    },

    /* ---------------- 价目表 ---------------- */
    async syncPricebook() {
      if (!api.online) await probe()
      if (!api.online) return false
      const j = await this.callApi('GET', '/api/pricebook')
      if (!j || !j.pricebook || typeof j.pricebook !== 'object' || Array.isArray(j.pricebook)) return false
      this.pricebook = j.pricebook
      this.persistNow()
      return true
    },
    async savePricebook(quiet) {
      this.persistNow()
      if (!api.online) await probe()
      if (!api.online) {
        if (!quiet) toast('价目表已保存到本地（离线模式）', 'ok')
        return { ok: true, local: true, msg: '价目表已保存到本地（离线模式）' }
      }
      const r = await this.callApi('POST', '/api/pricebook', { pricebook: this.pricebook })
      if (!r || r.ok === false) {
        const msg = (r && r.msg) || '价目表保存到服务器失败'
        if (!quiet) toast(msg, 'bad', 3500)
        return { ok: false, msg: msg }
      }
      if (r.pricebook && typeof r.pricebook === 'object' && !Array.isArray(r.pricebook)) {
        this.pricebook = r.pricebook
      }
      this.persistNow()
      this.addLog('info', r.msg || '价目表已保存到服务器')
      if (!quiet) toast(r.msg || '价目表已保存到服务器', 'ok', 3000)
      return r
    },
    async quoteTrial(title) {
      const text = String(title || '').trim()
      if (!text) return { ok: false, msg: '先粘贴一条标题' }
      if (!api.online) await probe()
      if (!api.online) return await runMock(this, 'trial_quote', { title: text })
      const saved = await this.savePricebook(true)
      if (saved && saved.ok === false) {
        return { ok: false, msg: '价目表保存失败：' + (saved.msg || '') }
      }
      const r = await this.callApi('POST', '/api/estimate/quote', { title: text })
      if (r && typeof r === 'object') return r
      return { ok: false, msg: '后端估价接口未响应' }
    },
    addBookItem(cat) {
      const book = this.pricebook
      const fields = { red: 'bare', gold: 'single', knife: 'single', weaponSkins: 'price', liquid: 'rate' }
      if (!Array.isArray(book[cat])) book[cat] = []
      if (cat === 'liquid') {
        book[cat].push({ label: '新档位', max: 0, rate: 0 })
      } else {
        const item = { name: '新道具' }
        item[fields[cat] || 'bare'] = 0
        if (cat !== 'weaponSkins') item.combo = 0
        book[cat].push(item)
      }
      if (this._ui) this._ui.bookFilter = 'all'
      this.persist()
    },
    deleteBookItems(list) {
      const byCat = {}
      list.forEach(function (x) {
        ;(byCat[x.cat] = byCat[x.cat] || []).push(x.idx)
      })
      const self = this
      Object.keys(byCat).forEach(function (c) {
        const arr = self.pricebook[c]
        if (!Array.isArray(arr)) return
        byCat[c]
          .sort(function (a, b) { return b - a })
          .forEach(function (i) { arr.splice(i, 1) })
      })
      this.persist()
    },
    async resetPricebook() {
      if (!api.online) await probe()
      if (api.online) {
        const r = await this.callApi('POST', '/api/pricebook/reset', {})
        if (r && r.ok !== false && r.pricebook) {
          this.pricebook = r.pricebook
          this.persistNow()
          this.addLog('info', r.msg || '已恢复引擎默认价目表')
          return r
        }
        return { ok: false, msg: (r && r.msg) || '恢复引擎默认价目表失败' }
      }
      this.pricebook = defaultPricebook()
      this.persistNow()
      return { ok: true, local: true, msg: '已恢复本地默认价目表' }
    },
    async importPricebook(data, fileName) {
      const keys = ['red', 'gold', 'knife', 'weaponSkins', 'liquid']
      if (data === null || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('顶层必须是对象（{"red": [...], ...}）')
      }
      const hit = keys.filter(function (k) { return Array.isArray(data[k]) })
      if (!hit.length) throw new Error('没识别到任何分类。至少要有一个：' + keys.join('、'))
      const base = this.pricebook || {}
      const book = {}
      keys.forEach(function (k) {
        book[k] = Array.isArray(data[k]) ? data[k] : base[k] || []
      })
      ;['discounts', 'liquidBase', 'brickPremium', 'combos'].forEach(function (k) {
        if (k in data) book[k] = data[k]
        else if (k in base) book[k] = base[k]
      })
      this.pricebook = book
      this.persist()
      const n = keys.reduce(function (s, k) { return s + (book[k] || []).length }, 0)
      const discTxt =
        book.discounts && typeof book.discounts === 'object' && book.discounts.cannotSecond != null
          ? '×' + book.discounts.cannotSecond
          : '默认'
      this.addLog('info', '已导入价目表 ' + fileName + '：' + hit.length + ' 类 / ' + n + ' 项')
      const saved = await this.savePricebook(true)
      return {
        hit: hit.length,
        total: n,
        discTxt: discTxt,
        saved: !(saved && saved.ok === false),
        saveMsg: (saved && saved.msg) || ''
      }
    },

    /* ---------------- 账号 / 批量预登录 ---------------- */
    async syncAccounts() {
      if (!api.online) await probe()
      if (!api.online) return false
      const j = await this.callApi('GET', '/api/accounts')
      if (!j || !Array.isArray(j.accounts)) return false
      this.accounts = j.accounts
      if (j.login && typeof j.login === 'object') {
        this.loginStatus = j.login
        this.loginRunning = !!j.login.running
      }
      this.persist()
      return true
    },
    async syncLoginStatus() {
      if (!api.online) return null
      const j = await this.callApi('GET', '/api/accounts/login/status')
      if (!j || typeof j !== 'object') return null
      const was = !!this.loginRunning
      this.loginStatus = j
      this.loginRunning = !!j.running
      if (was && !j.running) await this.syncAccounts()
      return j
    },
    async _accountPost(path, body) {
      if (!api.online) await probe()
      if (!api.online) return { ok: false, msg: '后端未连接' }
      try {
        const r = await http('POST', path, body || {})
        if (r && typeof r === 'object') {
          api.online = true
          api.lastProbe = Date.now()
          if (r.login && typeof r.login === 'object') {
            this.loginStatus = r.login
            this.loginRunning = !!r.login.running
          }
          if (r.ok !== false) await this.syncAccounts()
          return r
        }
      } catch (e) {
        return { ok: false, msg: String((e && e.message) || e) }
      }
      return { ok: false, msg: '后端未响应' }
    },
    _accountPhones(items) {
      const self = this
      return (items || []).map(function (x) {
        if (typeof x === 'string') return x
        return (self.accounts[x] || {}).phone
      }).filter(Boolean)
    },
    async freezeAccounts(idxs) {
      const phones = this._accountPhones(idxs)
      if (!phones.length) return { ok: false, msg: '没有选中账号' }
      return this._accountPost('/api/accounts/freeze', { phones: phones })
    },
    async unfreezeAccounts(idxs) {
      const phones = this._accountPhones(idxs)
      if (!phones.length) return { ok: false, msg: '没有选中账号' }
      return this._accountPost('/api/accounts/unfreeze', { phones: phones })
    },
    async uncooldownAccounts(idxs) {
      const phones = this._accountPhones(idxs)
      if (!phones.length) return { ok: false, msg: '没有选中账号' }
      return this._accountPost('/api/accounts/uncooldown', { phones: phones })
    },
    async deleteAccounts(idxs) {
      const phones = this._accountPhones(idxs)
      if (!phones.length) return { ok: false, msg: '没有选中账号' }
      const r = await this._accountPost('/api/accounts/delete', { phones: phones })
      if (r && r.ok) this.addLog('info', r.msg || ('已删除账号 ' + phones.length + ' 个'))
      return r
    },
    async reloginExpired(opts) {
      const o = opts || {}
      return this._accountPost('/api/accounts/relogin', {
        phones: o.phones || [],
        timeout: Number(o.timeout) || 180
      })
    },
    async pwdLogin(opts) {
      const o = opts || {}
      const body = {
        pool: o.pool || 'all',
        skip: o.skip !== false,
        timeout: Number(o.timeout) || 180
      }
      if (o.file_b64) {
        body.file_b64 = o.file_b64
        body.filename = o.filename || 'accounts.txt'
      }
      return this._accountPost('/api/accounts/login', body)
    },
    async loginStop() {
      return this._accountPost('/api/accounts/login/stop', {})
    },

    /* ---------------- 定时刷新（真实后端优先；离线时自动重试连接） ---------------- */
    applyStatus(j) {
      const rt = this.runtime
      if (!j || typeof j !== 'object') return
      if (typeof j.rounds === 'number') rt.rounds = j.rounds
      if (typeof j.run_since === 'number') {
        const sec = Number(j.run_since)
        rt.since = sec > 1e9 ? Math.round(sec * 1000) : 0
      }
      if (typeof j.hits === 'number') rt.hits = j.hits
      if (typeof j.seen === 'number') rt.seen = j.seen
      if (typeof j.paid === 'number') rt.paid = j.paid
      if (typeof j.errors === 'number') rt.errors = j.errors
      if (j.crawl_stats && typeof j.crawl_stats === 'object') {
        const cs = j.crawl_stats
        rt.crawlStats = {
          scraped: Number(cs.scraped) || 0,
          total: Number(cs.total) || 0,
          cancelled: Number(cs.cancelled) || 0,
          paid: Number(cs.paid) || 0,
          other: Number(cs.other) || 0
        }
      }
      // 锁单数：新后端给 orders_count；兼容旧后端（orders 是最后 80 单的列表）
      if (typeof j.orders_count === 'number') rt.orders = j.orders_count
      else if (typeof j.orders === 'number') rt.orders = j.orders
      else if (Array.isArray(j.orders)) rt.orders = j.orders.length
      if (typeof j.last_round_ms === 'number') rt.roundMs = j.last_round_ms
      else if (typeof j.roundMs === 'number') rt.roundMs = j.roundMs
      if (j.latency && typeof j.latency.p50 === 'number') {
        rt.p50 = j.latency.p50
        rt.p95 = typeof j.latency.p95 === 'number' ? j.latency.p95 : rt.p95
        if (typeof j.latency.slots === 'number') rt.slots = j.latency.slots
        if (typeof j.latency.sessions === 'number') rt.sessions = j.latency.sessions
        if (Array.isArray(j.latency.slots)) {
          rt.lanes = j.latency.slots.map(function (l, i) {
            const idx = Number(l && l.idx)
            const warm = Number(l && (l.ms != null ? l.ms : l.warm_ms))
            return {
              name: String((l && l.name) || ('L' + (Number.isFinite(idx) ? idx + 1 : i + 1))),
              proxy: String(l && (l.proxy || '') || ''),
              ready: !!(l && (l.alive != null ? l.alive : l.ready)),
              ms: Number.isFinite(warm) ? warm : 0
            }
          })
        }
        rt.latency.push(rt.p50)
        if (rt.latency.length > 60) rt.latency.shift()
      }
      if (j.detect_latency && typeof j.detect_latency.p50 === 'number') {
        rt.detectP50 = j.detect_latency.p50
        rt.detectP90 = typeof j.detect_latency.p90 === 'number' ? j.detect_latency.p90 : 0
        rt.detectN = typeof j.detect_latency.n === 'number' ? j.detect_latency.n : 0
        if (!Array.isArray(rt.detectLatency)) rt.detectLatency = []
        if (!Array.isArray(rt.detectP90Latency)) rt.detectP90Latency = []
        // 监控停止时不追加，避免图表被重复的旧值拉成一条直线
        if (rt.detectN > 0 && j.running !== false && !j.paused) {
          rt.detectLatency.push(rt.detectP50)
          rt.detectP90Latency.push(rt.detectP90)
          if (rt.detectLatency.length > 60) rt.detectLatency.shift()
          if (rt.detectP90Latency.length > 60) rt.detectP90Latency.shift()
        }
      }
      if (j.proxy_pool && typeof j.proxy_pool === 'object') {
        rt.proxyPool = {
          size: j.proxy_pool.size || 0,
          fastestMs: j.proxy_pool.fastest_ms || j.proxy_pool.fastestMs || 0,
          stats: j.proxy_pool.stats || (rt.proxyPool && rt.proxyPool.stats) || { ok: 0, fail: 0 }
        }
      }
      if (typeof j.paused === 'boolean') rt.paused = j.paused
      if (typeof j.running === 'boolean') rt.running = j.running
      else if (!('running' in j)) rt.running = true
      if (Array.isArray(j.events)) {
        const evs = []
        const chain = []
        j.events.forEach(function (e) {
          const raw = Number(e && e.ts)
          const ts = Number.isFinite(raw) ? (raw > 1e12 ? raw : raw * 1000) : Date.now()
          const kind = (e && e.kind) || 'info'
          const text = String((e && e.text) || '')
          evs.push({ ts: ts, kind: kind, text: text })
          const level = kind === 'error' ? 'error'
            : kind === 'warn' ? 'warn'
              : (kind === 'order' || kind === 'pay' || kind === 'hit') ? 'ok' : 'info'
          chain.push({ ts: ts, level: level, msg: text })
        })
        this.events = evs
        this.chainLog = chain
      }
      if (Array.isArray(j.listings)) {
        this.products = j.listings.map(function (p) {
          const rawTs = Number(p && p.listed_at)
          const est = Number(p && p.estimate)
          const prof = Number(p && p.profit)
          let base = p && p.base_status
          if (base !== 'old' && base !== 'new') base = (p && p.status === 'old') ? 'old' : 'new'
          return {
            id: String((p && p.product_id) || ''),
            pid: String((p && p.product_id) || ''),
            no: String((p && p.unique_no) || ''),
            name: String((p && p.title) || ''),
            attrs: Array.isArray(p && p.attrs) ? (p.attrs || []).map(String) : [],
            price: Number(p && p.price) || 0,
            estimate: (p && p.estimate !== null && p.estimate !== undefined && Number.isFinite(est)) ? est : null,
            profit: (p && p.profit !== null && p.profit !== undefined && Number.isFinite(prof)) ? prof : null,
            time: Number.isFinite(rawTs) && rawTs > 0 ? (rawTs > 1e12 ? rawTs : rawTs * 1000) : null,
            time_fallback: !!(p && p.listed_fallback),
            source: (p && p.listed_source) || '',
            base_status: base,
            hit: !!(p && p.hit),
            status: (p && p.hit) ? 'hit' : base
          }
        })
      }
      if (j.race_pool && typeof j.race_pool === 'object') {
        if (typeof j.race_pool.ready === 'number') rt.slots = j.race_pool.ready
        if (typeof j.race_pool.warm_running === 'boolean') this.warmRunning = j.race_pool.warm_running
        if (Array.isArray(j.race_pool.lanes)) {
          rt.raceLanes = j.race_pool.lanes.map(function (l) {
            const port = Number(l && (l.proxy_port != null ? l.proxy_port : l.port))
            const warm = Number(l && (l.warm_ms != null ? l.warm_ms : l.ms))
            return {
              name: String((l && l.name) || ''),
              proxy: String((l && l.proxy) || ''),
              proxy_port: Number.isFinite(port) && port > 0 ? port : null,
              ready: !!(l && l.ready),
              leased: !!(l && l.leased),
              warm_ms: Number.isFinite(warm) ? warm : 0,
              proxy_ttl_left: (l && l.proxy_ttl_left != null) ? l.proxy_ttl_left : null
            }
          })
        }
      }
      if (j.alipay && typeof j.alipay === 'object') {
        const al = j.alipay
        if (typeof al.ck_count === 'number') this.alipay.ckCount = al.ck_count
        if (typeof al.ck_age_min === 'number') this.alipay.ckAgeMin = Math.round(al.ck_age_min)
        if (typeof al.env_bytes === 'number') this.alipay.envBytes = al.env_bytes
        if (typeof al.env_age_min === 'number') this.alipay.envAgeMin = Math.round(al.env_age_min)
      }
      if (Array.isArray(j.hit_records)) {
        this.hitRecords = j.hit_records.map(function (r) {
          const rawTs = Number(r && r.hit_at)
          const rawPaid = Number(r && r.paid_at)
          const rawUpdate = Number(r && r.update_at)
          const est = Number(r && r.estimate)
          const prof = Number(r && r.profit)
          const paidAmt = Number(r && r.paid_amount)
          function ms(value) {
            return Number.isFinite(value) && value > 0 ? (value > 1e12 ? value : value * 1000) : null
          }
          return {
            key: String((r && r.product_id) || ''),
            productId: String((r && r.product_id) || ''),
            uniqueNo: String((r && r.unique_no) || ''),
            title: String((r && r.title) || ''),
            price: Number(r && r.price) || 0,
            estimate: (r && r.estimate !== null && r.estimate !== undefined && Number.isFinite(est)) ? est : null,
            profit: (r && r.profit !== null && r.profit !== undefined && Number.isFinite(prof)) ? prof : null,
            hitAt: ms(rawTs),
            updateAt: ms(rawUpdate),
            paidAt: ms(rawPaid),
            status: String((r && r.status) || 'processing'),
            result: String((r && r.result) || ''),
            orderId: String((r && r.order_id) || ''),
            payUrl: String((r && r.pay_url) || ''),
            errCode: String((r && r.err_code) || ''),
            message: String((r && r.message) || ''),
            failureReason: String((r && r.failure_reason) || ''),
            tradeStatus: String((r && r.trade_status) || ''),
            paidAmount: (r && r.paid_amount !== null && r.paid_amount !== undefined && Number.isFinite(paidAmt)) ? paidAmt : -1,
            account: String((r && r.account) || ''),
            attempts: Number(r && r.attempts) || 0,
            seats: Number(r && r.seats) || 0,
            pay: (r && r.pay && typeof r.pay === 'object') ? r.pay : {},
            verify: (r && r.verify && typeof r.verify === 'object') ? r.verify : {}
          }
        }).sort(function (a, b) { return (b.hitAt || 0) - (a.hitAt || 0) })
      }
      if (Array.isArray(j.orders)) {
        this.orders = j.orders.map(function (o) {
          const rawTs = Number(o && o.ts)
          const amt = Number(o && o.amount)
          return {
            orderId: String((o && (o.order_id || o.orderId)) || ''),
            product: String((o && (o.product_id || o.product)) || ''),
            amount: Number.isFinite(amt) ? amt : 0,
            account: String((o && o.account) || ''),
            status: (o && o.status) ? String(o.status) : ((o && o.ok === false) ? 'failed' : 'pending'),
            time: Number.isFinite(rawTs) && rawTs > 0 ? (rawTs > 1e12 ? rawTs : rawTs * 1000) : Date.now(),
            payUrl: String((o && o.pay_url) || ''),
            message: String((o && o.message) || '')
          }
        }).filter(function (o) {
          return o.orderId || o.status === 'pending' || o.status === 'paid'
        }).sort(function (a, b) { return b.time - a.time })
      }
    },
    mockTick() {
      const rt = this.runtime
      if (!rt.running || rt.paused) return
      rt.rounds += 1
      rt.roundMs = Math.max(120, Math.min(900, rt.roundMs + Math.round((Math.random() - 0.5) * 24)))
      if (Math.random() < 0.14) rt.seen += 1
      const v = Math.max(120, rt.p50 + Math.round((Math.random() - 0.5) * 26))
      rt.p50 = Math.round(rt.p50 * 0.8 + v * 0.2)
      rt.p95 = Math.max(rt.p50 + 60, Math.round(rt.p95 * 0.9 + rt.p50 * 2.1 * 0.1))
      rt.n += 1
      rt.latency.push(rt.p50)
      if (rt.latency.length > 60) rt.latency.shift()
      const d50 = Math.max(3000, Math.round((Number(rt.detectP50) || 6000) + (Math.random() - 0.5) * 160))
      const d90 = Math.max(d50, Math.round((Number(rt.detectP90) || 7800) * 0.9 + (d50 + 1500) * 0.1))
      rt.detectP50 = d50
      rt.detectP90 = d90
      rt.detectN = (Number(rt.detectN) || 0) + 1
      if (!Array.isArray(rt.detectLatency)) rt.detectLatency = []
      if (!Array.isArray(rt.detectP90Latency)) rt.detectP90Latency = []
      rt.detectLatency.push(d50)
      rt.detectP90Latency.push(d90)
      if (rt.detectLatency.length > 60) rt.detectLatency.shift()
      if (rt.detectP90Latency.length > 60) rt.detectP90Latency.shift()
      this.persist()
    },
    tick() {
      const wasOffline = !api.online
      http('GET', '/api/status')
        .then((j) => {
          if (!j || typeof j !== 'object') throw new Error('无效状态')
          api.online = true
          api.lastProbe = Date.now()
          this.applyStatus(j)
          if (wasOffline) this.loadConfig()
          this.syncLogs()
        })
        .catch(() => {
          api.online = false
          api.lastProbe = Date.now()
          this.mockTick()
        })
    }
  }
})
