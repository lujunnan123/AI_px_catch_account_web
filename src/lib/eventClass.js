// 事件流分类：把同一份后端事件按来源拆成监控流 / 支付下单流。
// scope=monitor：上架、跳过、监控运行状态与抓取异常
// scope=order：  命中、赛马预热、锁单、支付
// scope=system： 配置、账号登录等，不出现在监控/支付事件流

const CATEGORY = {
  listing: { key: 'listing', category: '上架', scope: 'monitor' },
  skip: { key: 'skip', category: '跳过', scope: 'monitor' },
  monitor: { key: 'monitor', category: '监控', scope: 'monitor' },
  hit: { key: 'hit', category: '命中', scope: 'order' },
  warm: { key: 'warm', category: '预热', scope: 'order' },
  order: { key: 'order', category: '下单', scope: 'order' },
  pay: { key: 'pay', category: '支付', scope: 'order' },
  system: { key: 'system', category: '系统', scope: 'system' }
}

const MONITOR_TEXT = [
  /^监控/,
  /监控(浏览器|爬虫|会话|已启动|已停止|已暂停|已恢复)/,
  /多会话就绪/,
  /代理池预取/,
  /代理池补货/,
  /预热完成，存量/,
  /存量 \d+ 条/,
  /熔断/,
  /第 \d+ 次失败/,
  /^重建失败/,
  /浏览器已失效/,
  /api\/search\//,
  /监控启动|监控浏览器重建|监控爬虫会话/
]

const WARM_TEXT = [
  /\[下单\]/,
  /赛马/,
  /会话池/,
  /预热/,
  /下单代理/,
  /代理模式/,
  /账号 acc_/,
  /没有可用账号/,
  /候选 \d+ 个/,
  /影子席位/,
  /心跳失败/,
  /代理轮换/,
  /代理预取/,
  /重建成功/,
  /重建失败/,
  /出口无缝切换/,
  /关闭旧赛马池/,
  /常驻会话池/,
  /账号 .*启动失败/,
  /备用池补货/,
  /提取接口.*IP/,
  /冷却中|已永久冻结/
]

const ORDER_TEXT = [/锁单/, /下单/, /命中/, /跳过下单/]
const PAY_TEXT = [/支付/, /收银台/, /prepay/i, /付款/, /核单记录/, /核单失败/]

function levelOf(kind) {
  const k = String(kind || '').toLowerCase()
  if (k === 'error' || k === 'bad' || k === 'e') return 'error'
  if (k === 'warn' || k === 'warning' || k === 'w') return 'warn'
  if (k === 'order' || k === 'pay' || k === 'hit' || k === 'ok' || k === 'success') return 'ok'
  return 'info'
}

function matches(patterns, text) {
  for (let i = 0; i < patterns.length; i++) {
    if (patterns[i].test(text)) return true
  }
  return false
}

export function classifyEvent(e) {
  const kind = String((e && e.kind) || '').toLowerCase()
  const text = String((e && (e.text || e.msg)) || '')
  const level = levelOf(kind)
  let cat = CATEGORY.system

  if (kind === 'new') cat = CATEGORY.listing
  else if (kind === 'skip') cat = CATEGORY.skip
  else if (kind === 'hit') cat = CATEGORY.hit
  else if (kind === 'order') cat = CATEGORY.order
  else if (kind === 'pay') cat = CATEGORY.pay
  else if (matches(MONITOR_TEXT, text)) cat = CATEGORY.monitor
  else if (matches(WARM_TEXT, text)) cat = CATEGORY.warm
  else if (/命中/.test(text)) cat = CATEGORY.hit
  else if (matches(ORDER_TEXT, text)) cat = CATEGORY.order
  else if (matches(PAY_TEXT, text)) cat = CATEGORY.pay

  return { key: cat.key, category: cat.category, scope: cat.scope, level: level }
}

export function classifyLogRow(row) {
  const c = classifyEvent({
    kind: row && (row.kind || row.level),
    text: row && (row.msg || row.text)
  })
  return {
    category: (row && row.category) || c.category,
    key: (row && row.key) || c.key,
    scope: (row && row.scope) || c.scope,
    level: (row && row.level) || c.level
  }
}
