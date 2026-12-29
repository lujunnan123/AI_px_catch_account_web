import { sampleRows } from './demo.mjs'
import { fail } from './auth.mjs'
import { reviewPasswords } from './review-password.mjs'

const statuses = ['待处理', '交易中', '已成交', '未成交']
const textFields = { game: 64, platform: 32, type: 32, product: 128, order_id: 128, title: 1024,
  account: 128, operator: 20, qq: 12, note: 200 }
const required = ['game', 'platform', 'type', 'product']

// 白名单输出；密码在登录鉴权后下发。不向客户端透传 runner 的额外字段。
function project(row) {
  const out = { id: String(row.id || row.order_id || row.product), status: row.status || '待处理' }
  for (const key in textFields) out[key] = String(row[key] ?? '')
  for (const key of ['price', 'time', 'updated', 'paid_at']) out[key] = Number(row[key]) || 0
  out.updated ||= out.time
  out.game ||= '三角洲行动'
  out.platform ||= '螃蟹'
  out.type ||= '个人号'
  return out
}

function changes(input, row) {
  const patch = {}
  for (const [key, max] of Object.entries(textFields)) {
    if (!(key in input) || input[key] === row[key]) continue
    if (typeof input[key] !== 'string' || input[key].length > max) fail(400, '文本内容无效或过长：' + key)
    patch[key] = input[key].trim()
  }
  for (const key of ['price', 'time', 'updated', 'paid_at']) {
    if (!(key in input) || input[key] === row[key]) continue
    const n = input[key]
    if (!Number.isFinite(n) || n < 0 || (key !== 'price' && (!Number.isSafeInteger(n) || n > 253402300799999)))
      fail(400, '金额或时间无效')
    patch[key] = n
  }
  if ('status' in input) patch.status = input.status
  const next = { ...row, ...patch }
  if (!statuses.includes(next.status) || required.some(k => !next[k])) fail(400, '请填写完整核单信息')
  if (next.status !== '待处理' && !next.operator.trim()) fail(400, '请填写操作人')
  if (next.qq && !/^\d{5,12}$/.test(next.qq)) fail(400, 'QQ 应为 5 至 12 位数字')
  patch.updated ??= Date.now()
  if (!next.time || patch.updated < next.time) fail(400, '更新时间不能早于抢号时间')
  return patch
}

export function setupReview(db, { dir, runner, allowDemo, demo }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS revisions (
      source TEXT, id TEXT, patch TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(source,id)
    );
    CREATE TABLE IF NOT EXISTS demo_operators (name TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS demo_start (time INTEGER PRIMARY KEY);
  `)
  const passwords = reviewPasswords(dir, db)
  let connected = false
  let samples
  const busy = new Set()

  async function call(path, data) {
    const res = await fetch(new URL('/api/review' + path, runner), {
      signal: AbortSignal.timeout(8000), redirect: 'error',
      ...(data && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    })
    const result = await res.json()
    if (!res.ok || result.ok === false) fail(502, result.msg || result.detail || '核单服务请求失败')
    return result
  }

  async function snapshot() {
    if (!demo) {
      try {
        const result = await call('')
        if (!Array.isArray(result.records)) fail(502, '核单数据格式错误')
        connected = true
        return { source: 'runner', records: result.records, operators: result.operators || [] }
      } catch (e) {
        if (e.status) throw e
        if (!allowDemo || connected || e.cause?.code !== 'ECONNREFUSED') fail(503, '无法连接核单服务')
      }
    }
    if (!samples) {
      const first = db.prepare('SELECT time FROM demo_start').get()
      const start = first?.time || Date.now()
      samples = sampleRows(start)
      if (!first) {
        db.prepare('INSERT INTO demo_start VALUES (?)').run(start)
        for (const name of new Set(samples.map(r => r.operator).filter(Boolean))) addDemoOperator(name)
      }
    }
    return { source: 'demo', records: samples, operators: db.prepare('SELECT name FROM demo_operators').all().map(r => r.name) }
  }
  function addDemoOperator(name) {
    return db.prepare('INSERT OR IGNORE INTO demo_operators VALUES (?)').run(name)
  }

  async function list() {
    const { source, records, operators } = await snapshot()
    const edits = new Map(db.prepare('SELECT * FROM revisions WHERE source=?').all(source).map(e => [e.id, e]))
    const rows = records.map(raw => {
      const row = project(raw)
      const edit = edits.get(row.id)
      const { sealedPassword, demoPassword, ...fields } = edit ? JSON.parse(edit.patch) : {}
      Object.assign(row, fields)
      // undefined 表示从未编辑，null 表示已清空，不能再回退到上游旧密码。
      if (row.account) {
        const key = source === 'demo' ? 'demoPassword' : 'account_password'
        if (sealedPassword?.account === row.account) {
          row[key] = passwords.open(source, row.id, sealedPassword)
        } else if (sealedPassword === undefined) {
          if (source === 'demo' && demoPassword !== undefined) row[key] = demoPassword
          else if (row.account === String(raw.account) && typeof raw[key] === 'string') row[key] = raw[key]
        }
      }
      return { ...row, version: edit?.version || 0 }
    })
    return { ok: true, records: rows, operators, source }
  }

  async function write(path, input, { onlyPending = false } = {}) {
    const { source, records } = await snapshot()
    if (input.source !== source) fail(409, '数据源已变化，请刷新后重试')
    if (path !== '/update') {
      const name = String(input.name || '').trim()
      if (!name || name.length > 20) fail(400, '请填写 1 至 20 字的姓名')
      if (source === 'runner') return call(path, { name })
      const result = path === '/operators' ? addDemoOperator(name)
        : db.prepare('DELETE FROM demo_operators WHERE name=?').run(name)
      if (!result.changes) fail(409, '操作人已存在或已删除')
      return { ok: true }
    }

    const raw = records.find(r => String(r.id || r.order_id || r.product) === input.id)
    if (!raw) fail(404, '核单记录不存在')
    const row = project(raw)
    const id = row.id
    const edit = db.prepare('SELECT * FROM revisions WHERE source=? AND id=?').get(source, id)
    if (busy.has(id) || input.version !== (edit?.version || 0)) fail(409, '该记录已更改，请关闭后重新编辑')
    const previous = edit ? JSON.parse(edit.patch) : {}
    const current = { ...row, ...previous }
    if (onlyPending && current.status !== '待处理') fail(409, '该核单已处理')
    const patch = { ...previous, ...changes(input, current) }
    const { account, status, operator, qq, note } = { ...row, ...patch }
    const password = 'account_password' in input ? input.account_password
      : source === 'demo' ? input.demoPassword : undefined
    if (password !== undefined || account !== current.account) {
      if (password !== undefined && (typeof password !== 'string' || password.length > 128))
        fail(400, '密码最多 128 个字符')
      if (password && !account) fail(400, '请先填写账号')
      delete patch.demoPassword
      patch.sealedPassword = password ? passwords.seal(source, id, account, password) : null
    }
    busy.add(id)
    try {
      // 原核单接口只支持首次处理。其余修订按原始 ID 叠加，不写订单或支付接口。
      if (source === 'runner' && row.status === '待处理' && status !== '待处理')
        await call(path, { id, status, operator, qq, note })
      if (source === 'demo' && operator) addDemoOperator(operator)
      db.prepare('INSERT OR REPLACE INTO revisions VALUES (?,?,?,?)')
        .run(source, id, JSON.stringify(patch), input.version + 1)
      return { ok: true }
    } finally {
      busy.delete(id)
    }
  }

  // 普通用户只可把手头的待处理核单标记为三种处理结果，并填写操作人、QQ 和说明。
  async function updateStatus(input) {
    const allowed = new Set(['id', 'source', 'version', 'status', 'operator', 'qq', 'note'])
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, '请求格式错误')
    if (Object.keys(input).some(key => !allowed.has(key))) fail(403, '普通用户只能处理核单状态')
    if (typeof input.id !== 'string' || !input.id) fail(400, '缺少核单编号')
    if (typeof input.source !== 'string' || !input.source) fail(400, '缺少数据源')
    if (!Number.isSafeInteger(input.version) || input.version < 0) fail(400, '版本号无效')
    if (!['已成交', '交易中', '未成交'].includes(input.status)) fail(400, '状态无效')
    if (typeof input.operator !== 'string') fail(400, '请填写操作人')
    const operator = input.operator.trim()
    if (!operator || operator.length > 20) fail(400, '请填写 1 至 20 字的操作人')
    const patch = {
      id: input.id, source: input.source, version: input.version,
      status: input.status, operator
    }
    if ('qq' in input) patch.qq = input.qq
    if ('note' in input) patch.note = input.note
    return write('/update', patch, { onlyPending: true })
  }

  return { list, write, updateStatus }
}
