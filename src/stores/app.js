/* ============================================================
   px_catch_account 管理台 · Pinia 应用状态
   - state 直接来自 hydrate()（localStorage 旧存档迁移 / 种子数据）
   - 所有业务动作集中在这里；视图组件只负责绑定与调用
   ============================================================ */
import { defineStore } from 'pinia'
import { hydrate, defaultPricebook, runMock } from '../lib/mock.js'
import { api, http, saveStore, toast, debounce, deepMerge } from '../lib/core.js'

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
  state: () => hydrate(),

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

    /* ---------------- 动作执行（真实后端优先，否则 Mock） ---------------- */
    async callApi(method, path, body) {
      if (!api.online) return null
      try {
        return await http(method, path, body)
      } catch (e) {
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
          stop_monitor: ['POST', '/api/monitor/stop', '监控已停止']
        }
        if (apiMap[action] && api.online) {
          const r = await this.callApi(apiMap[action][0], apiMap[action][1], {})
          if (r && typeof r === 'object') {
            return Object.assign({ ok: r.ok !== false }, r, { msg: r.msg || apiMap[action][2] })
          }
          return { ok: false, msg: '后端未响应：' + action }
        }
        if (action === 'manual_order') {
          const r = await this.callApi('POST', '/api/order/' + encodeURIComponent(payload.pid))
          return r || (await runMock(this, action, payload))
        }
        if (action === 'manual_pay') {
          const r = await this.callApi('POST', '/api/pay/' + encodeURIComponent(payload.oid))
          return r || (await runMock(this, 'protocol_pay', payload))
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
      if (r.ok !== false) {
        this.runtime.running = true
        this.runtime.paused = false
      }
      return this.afterAction(r)
    },
    async pauseMonitor() {
      const r = await this.runAction('pause')
      if (r.ok !== false) this.runtime.paused = true
      return this.afterAction(r)
    },
    async resumeMonitor() {
      const r = await this.runAction('resume')
      if (r.ok !== false) {
        this.runtime.paused = false
        this.runtime.running = true
      }
      return this.afterAction(r)
    },
    async stopMonitor() {
      const r = await this.runAction('stop_monitor')
      if (r.ok !== false) {
        this.runtime.running = false
        this.runtime.paused = true
      }
      return this.afterAction(r)
    },

    /* ---------------- 配置读写（线上从服务器 config.yaml 读 / 写回） ---------------- */
    async loadConfig() {
      if (!api.online) return false
      const j = await this.callApi('GET', '/api/config')
      if (!j || typeof j !== 'object' || Array.isArray(j)) return false
      this.config = deepMerge(this.config, j)
      this.persist()
      return true
    },
    async saveConfig() {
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
      return r
    },

    /* ---------------- 模拟下单（页面里先弹确认） ---------------- */
    async simOrder() {
      const r = await this.runAction('sim_order')
      if (r && r.ok) {
        this.alipay.cashierSavedAt = Date.now()
        this.addEvent('order', '模拟下单拿到收银台链接')
        this.addLog('ok', '模拟下单完成：链接已回填，CK/指纹已刷新')
        toast('链接已回填输入框', 'ok')
      } else if (r && r.msg) {
        toast(r.msg, r.ok === false ? 'bad' : 'ok')
      }
      this.persist()
      return r
    },

    /* ---------------- 价目表 ---------------- */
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
    resetPricebook() {
      this.pricebook = defaultPricebook()
    },
    importPricebook(data, fileName) {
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
      return { hit: hit.length, total: n, discTxt }
    },

    /* ---------------- 账号 / 批量预登录 ---------------- */
    freezeAccounts(idxs) {
      const self = this
      idxs.forEach(function (i) {
        const a = self.accounts[i]
        if (a) a.status = 'frozen'
      })
      this.persist()
    },
    unfreezeAccounts(idxs) {
      const self = this
      idxs.forEach(function (i) {
        const a = self.accounts[i]
        if (a) {
          a.status = 'ok'
          a.cooldownMin = 0
        }
      })
      this.persist()
    },
    uncooldownAccounts(idxs) {
      const self = this
      idxs.forEach(function (i) {
        const a = self.accounts[i]
        if (a) {
          a.status = 'ok'
          a.cooldownMin = 0
        }
      })
      this.persist()
    },
    deleteAccounts(idxs) {
      const sorted = idxs.slice().sort(function (a, b) { return b - a })
      const self = this
      sorted.forEach(function (i) {
        if (self.accounts[i]) self.accounts.splice(i, 1)
      })
      this.addLog('info', '已删除选中账号 ' + sorted.length + ' 个')
      this.persist()
    },
    reloginExpired() {
      const expired = this.accounts.filter(function (a) { return a.status === 'need_login' })
      if (!expired.length) return 0
      expired.forEach(function (a) {
        a.status = 'ok'
        a.cooldownMin = 0
      })
      this.addLog('info', '复活重登完成：' + expired.length + ' 个账号')
      this.persist()
      return expired.length
    },
    pwdLogin() {
      const need = this.accounts.filter(function (a) { return a.status === 'need_login' })
      if (!need.length) return 0
      this.addLog('info', '批量密码登录开始：' + need.length + ' 个号')
      need.forEach(function (a) {
        a.status = 'ok'
        a.cooldownMin = 0
      })
      this.loginRunning = false
      this.addLog('info', '批量密码登录完成：' + need.length + ' 个号已保存登录态')
      this.persist()
      return need.length
    },
    loginStop() {
      this.loginRunning = false
      this.addLog('info', '预登录已停止')
      this.persist()
    },

    /* ---------------- 定时刷新（模拟实时 / 轮询后端） ---------------- */
    tick() {
      const rt = this.runtime
      if (api.online) {
        http('GET', '/api/status')
          .then(function (j) {
            if (!j || typeof j !== 'object') return
            if (typeof j.rounds === 'number') rt.rounds = j.rounds
            if (typeof j.hits === 'number') rt.hits = j.hits
            if (typeof j.seen === 'number') rt.seen = j.seen
            if (typeof j.paid === 'number') rt.paid = j.paid
            if (typeof j.errors === 'number') rt.errors = j.errors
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
              rt.latency.push(rt.p50)
              if (rt.latency.length > 60) rt.latency.shift()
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
          })
          .catch(function () {})
      } else if (rt.running && !rt.paused) {
        rt.rounds += 1
        rt.roundMs = Math.max(120, Math.min(900, rt.roundMs + Math.round((Math.random() - 0.5) * 24)))
        if (Math.random() < 0.14) rt.seen += 1
        const v = Math.max(120, rt.p50 + Math.round((Math.random() - 0.5) * 26))
        rt.p50 = Math.round(rt.p50 * 0.8 + v * 0.2)
        rt.p95 = Math.max(rt.p50 + 60, Math.round(rt.p95 * 0.9 + rt.p50 * 2.1 * 0.1))
        rt.n += 1
        rt.latency.push(rt.p50)
        if (rt.latency.length > 60) rt.latency.shift()
        this.persist()
      }
    }
  }
})
