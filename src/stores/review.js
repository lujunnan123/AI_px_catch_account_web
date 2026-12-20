import { defineStore } from 'pinia'
import { loadStore, saveStore } from '../lib/core.js'

// 核单结果与订单支付状态独立。演示记录按同一时间锚点生成，只持久化人工修改。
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
      // 仅用于核单列表排版的虚构手机号和密码，不读取登录账号池。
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

export const useReviewStore = defineStore('review', {
  state: () => {
    const { startedAt = Date.now(), edits = {} } = loadStore().review || {}
    return { startedAt, rows: sampleRows(startedAt), edits }
  },
  getters: {
    records: (state) => state.rows.map(row => ({ ...row, ...state.edits[row.product] }))
  },
  actions: {
    record(product, { status, operator, qq, note }) {
      this.edits[product] = { status, operator, qq, note, updated: Date.now() }
      saveStore({ review: { startedAt: this.startedAt, edits: this.edits } })
    }
  }
})
