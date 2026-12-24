import { defineStore } from 'pinia'
import { api, http, loadStore, probe, saveStore } from '../lib/core.js'

// 核单结果与订单支付状态独立。离线时保留演示记录与本地人工修改；
// 在线时以后端 /api/review 的支付成功记录为准。
function sampleRows(startedAt) {
  const rows = []
  let time = startedAt - 8 * 60000
  for (let i = 0; i < 360; i++) {
    const product = 'SJPT' + (9301 - i * 13)
    const status = i < 6 ? '待处理' : i < 13 ? '交易中' : i % 3 === 0 ? '已成交' : '未成交'
    const handled = status !== '待处理'
    const delay = (10 + (i * 193) % 600) * 60000
    rows.push({
      product, time, status,
      game: '三角洲行动',
      platform: i % 9 === 7 ? '盼之' : '螃蟹',
      type: i % 5 === 3 ? '商家号' : '个人号',
      account: '100' + (26001234 + i * 73159),
      demoPassword: 'Demo' + (1000 + (i * 317 + 162) % 9000),
      price: 120 + (i * 283 + 70) % 880,
      updated: handled ? Math.min(startedAt, time + delay) : time,
      operator: handled ? ['小林', '小陈', '小周', '小徐'][i % 4] : '',
      qq: '', note: status === '交易中' ? '等待确认' : ''
    })
    time -= (i < 4 ? 18 + i * 7 : 25 + (i * 137) % 260) * 60000
  }
  return rows
}

function normalizeRow(row) {
  const out = { ...(row || {}) }
  out.id = String(out.id || out.order_id || out.product || '')
  out.order_id = String(out.order_id || '')
  out.product = String(out.product || '')
  out.game = String(out.game || '三角洲行动')
  out.platform = String(out.platform || '螃蟹')
  out.type = String(out.type || '个人号')
  out.account = String(out.account || '')
  out.demoPassword = String(out.demoPassword || '')
  out.price = Number(out.price) || 0
  out.status = String(out.status || '待处理')
  out.operator = String(out.operator || '')
  out.qq = String(out.qq || '')
  out.note = String(out.note || '')
  out.time = Number(out.time) || Date.now()
  out.updated = Number(out.updated) || out.time
  return out
}

export const useReviewStore = defineStore('review', {
  state: () => {
    const saved = loadStore().review || {}
    const startedAt = saved.startedAt || Date.now()
    return {
      startedAt,
      rows: sampleRows(startedAt),
      edits: saved.edits || {},
      operators: Array.isArray(saved.operators) ? saved.operators : [],
      backend: false,
      loaded: false
    }
  },
  getters: {
    records: (state) => state.backend && state.loaded
      ? state.rows
      : state.rows.map(row => ({ ...row, ...state.edits[row.product] }))
  },
  actions: {
    _saveLocal() {
      saveStore({
        review: {
          startedAt: this.startedAt,
          edits: this.edits,
          operators: this.operators
        }
      })
    },
    async sync() {
      if (!api.online) await probe()
      if (!api.online) {
        if (!this.loaded) this.backend = false
        return false
      }
      try {
        const j = await http('GET', '/api/review')
        if (!j || !Array.isArray(j.records)) return false
        this.rows = j.records.map(normalizeRow)
        this.operators = Array.isArray(j.operators) ? j.operators.map(String) : []
        this.backend = true
        this.loaded = true
        return true
      } catch (e) {
        return false
      }
    },
    async record(product, payload) {
      const data = payload || {}
      const recordId = String(data.id || product || '')
      if (api.online && this.backend) {
        try {
          const r = await http('POST', '/api/review/update', {
            id: recordId,
            status: data.status,
            operator: data.operator,
            qq: data.qq || '',
            note: data.note || ''
          })
          if (r && Array.isArray(r.operators)) this.operators = r.operators.map(String)
          if (r && r.ok === false) return r
          await this.sync()
          return r || { ok: false, msg: '核单更新失败' }
        } catch (e) {
          return { ok: false, msg: String((e && e.message) || e) }
        }
      }
      this.edits[product] = {
        status: data.status,
        operator: data.operator,
        qq: data.qq || '',
        note: data.note || '',
        updated: Date.now()
      }
      if (data.operator && this.operators.indexOf(data.operator) < 0) {
        this.operators.push(data.operator)
      }
      this._saveLocal()
      return { ok: true }
    },
    async addOperator(name) {
      const n = String(name || '').trim().slice(0, 20)
      if (!n) return { ok: false, msg: '请输入操作人姓名' }
      if (api.online && this.backend) {
        try {
          const r = await http('POST', '/api/review/operators', { name: n })
          if (r && Array.isArray(r.operators)) this.operators = r.operators.map(String)
          return r || { ok: false, msg: '新增操作人失败' }
        } catch (e) {
          return { ok: false, msg: String((e && e.message) || e) }
        }
      }
      if (this.operators.indexOf(n) >= 0) {
        return { ok: false, msg: '该操作人已存在', operators: this.operators.slice() }
      }
      this.operators.push(n)
      this._saveLocal()
      return { ok: true, operators: this.operators.slice(), msg: '已新增操作人' }
    },
    async deleteOperator(name) {
      const n = String(name || '').trim()
      if (!n) return { ok: false, msg: '请选择要删除的操作人' }
      if (api.online && this.backend) {
        try {
          const r = await http('POST', '/api/review/operators/delete', { name: n })
          if (r && Array.isArray(r.operators)) this.operators = r.operators.map(String)
          return r || { ok: false, msg: '删除操作人失败' }
        } catch (e) {
          return { ok: false, msg: String((e && e.message) || e) }
        }
      }
      if (this.operators.indexOf(n) < 0) {
        return { ok: false, msg: '操作人不存在', operators: this.operators.slice() }
      }
      this.operators = this.operators.filter(x => x !== n)
      this._saveLocal()
      return { ok: true, operators: this.operators.slice(), msg: '已删除操作人' }
    }
  }
})
