import { fmtDateTime } from './core.js'

export const statuses = ['待处理', '交易中', '已成交', '未成交']
export const periods = ['全部', '今日', '昨日', '本周', '本月', '上月']

export function dayKey(time) {
  return fmtDateTime(time).slice(0, 10)
}

// 使用本地日历，避免 UTC 换日导致开始或结束日期少一天。
export function dateRange(period, today) {
  const y = today.getFullYear()
  const m = today.getMonth()
  const d = today.getDate()
  const day = (offset) => dayKey(new Date(y, m, d + offset))
  switch (period) {
    case '今日': return [day(0), day(0)]
    case '昨日': return [day(-1), day(-1)]
    case '本周': return [day(-((today.getDay() + 6) % 7)), day(0)]
    case '本月': return [dayKey(new Date(y, m, 1)), day(0)]
    case '上月': return [dayKey(new Date(y, m - 1, 1)), dayKey(new Date(y, m, 0))]
    default: return ['', '']
  }
}

export function summarize(rows) {
  const counts = Object.fromEntries(statuses.map(status => [status, 0]))
  let duration = 0
  for (const row of rows) {
    counts[row.status]++
    if (row.status === '已成交' || row.status === '未成交') duration += row.updated - row.time
  }
  const closed = counts['已成交'] + counts['未成交']
  return {
    total: rows.length, counts,
    rate: closed ? (100 * counts['已成交'] / closed).toFixed(1) + '%' : '—',
    average: closed ? (duration / closed / 3600000).toFixed(1) + ' 小时' : '—'
  }
}

export function reviewCsv(rows) {
  function cell(value) {
    // 备注等自由文本在电子表格里也只按文本处理。
    const text = String(value).replace(/^(?=\s*[=+@-])/, "'")
    return '"' + text.replaceAll('"', '""') + '"'
  }
  const lines = rows.map(r => [
    r.platform, r.game, r.account, r.type, r.product, r.price, r.status, r.note, r.qq,
    fmtDateTime(r.time), r.operator, fmtDateTime(r.updated)
  ].map(cell).join(','))
  lines.unshift('平台,游戏,账号,类型,商品编号,价格,状态,说明,QQ,抢号时间,操作人,更新时间')
  return '\uFEFF' + lines.join('\r\n')
}
