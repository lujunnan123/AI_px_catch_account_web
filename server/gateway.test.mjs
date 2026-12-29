import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { createGateway } from './gateway.mjs'
import { setupAuth } from './auth.mjs'

async function listen(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return new URL('http://127.0.0.1:' + server.address().port)
}

async function fixture(t, runner) {
  const dir = mkdtempSync(join(tmpdir(), 'pxb-login-'))
  const gateway = createGateway({ dir, runner, demo: !runner })
  t.after(gateway.close)
  const base = await listen(t, gateway.handle)
  const db = new DatabaseSync(join(dir, 'console.sqlite'))
  const auth = setupAuth(db)
  const pass = randomUUID()
  await auth.saveUser(1, { username: 'admin', password: pass })
  await auth.saveUser(2, { username: 'user', password: pass })
  db.close()

  async function request(path, cookie = '', body, expected = 200) {
    const res = await fetch(new URL('/api/' + path, base), {
      method: body ? 'POST' : 'GET', body: JSON.stringify(body),
      headers: { cookie, 'content-type': 'application/json' }
    })
    assert.equal(res.status, expected, path + ': ' + res.status)
    return { ...await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] }
  }
  const login = async (username, password = pass) => (await request('auth/login', '', { username, password })).cookie
  return { dir, request, login, admin: await login('admin'), reader: await login('user'), pass }
}

test('登录、退出、核单访问、修改用户凭据后旧会话失效', async t => {
  const { admin, reader, request, login, pass } = await fixture(t)
  await request('review', '', undefined, 401)
  await request('auth/login', '', { username: 'user', password: 'incorrect' }, 401)
  assert.equal((await request('auth/session', reader)).user.role, 'user')
  for (const path of ['admin/users', 'config', 'status', 'records/export'])
    await request(path, reader, undefined, 403)
  for (const path of ['review/operators', 'review/operators/delete'])
    await request(path, reader, {}, 403)
  const account = { username: '测试用户', password: pass, role: 'admin' }
  await request('admin/users', admin, account)
  await request('admin/users', admin, account, 409)
  const user = (await request('admin/users', admin)).users.at(-1)
  assert.deepEqual(Object.keys(user).sort(), ['id', 'role', 'username'])
  assert.equal(user.role, 'user')
  const before = await login(account.username)
  await request('admin/users/' + user.id, admin, { username: 'changed' })
  await request('review', before, undefined, 401)
  const renamed = await login('changed')
  const password = randomUUID()
  await request('admin/users/' + user.id, admin, { username: 'changed', password })
  await request('review', renamed, undefined, 401)
  await request('auth/login', '', { username: 'changed', password: pass }, 401)
  const after = await login('changed', password)
  await request('auth/logout', after, {})
  assert.equal((await request('auth/session', after)).user, null)
  await request('admin/users/1', admin, { username: 'owner', password })
  await request('admin/users', admin, undefined, 401)
  assert.equal((await request('auth/session', await login('owner', password))).user.role, 'admin')
})

test('演示核单全字段、重复修订、核单同步和版本冲突', async t => {
  const { admin, reader, request } = await fixture(t)
  const { source, records } = await request('review', admin)
  assert.equal(source, 'demo')
  const row = records[0]
  const fields = {
    product: 'test', order_id: 'order1', game: '新游戏', platform: '新平台', type: '商家号',
    time: 123000, paid_at: 124000, updated: 125000, title: '测试', account: 'sample', price: 12.34,
    operator: '测试', note: '已处理', qq: '123456', status: '已成交'
  }
  const input = { ...row, ...fields, source, demoPassword: 'demo' }
  await request('review/update', admin, { ...input, price: -1 }, 400)
  await request('review/update', admin, input)
  await request('review/update', admin, input, 409)
  const result = (await request('review', reader)).records[0]
  assert.deepEqual(result, { ...fields, id: row.id, version: 1, demoPassword: 'demo' })
  const saved = (await request('review', admin)).records[0]
  assert.equal(saved.demoPassword, 'demo')
  await request('review/update', admin, { ...saved, source, status: '待处理', operator: '' })
  assert.equal((await request('review', reader)).records[0].status, '待处理')
})

test('普通用户可查看密码并仅处理待处理核单状态', async t => {
  const { admin, reader, request } = await fixture(t)
  const before = (await request('review', admin)).records[0]
  await request('review/update', admin, {
    ...before, source: 'demo', demoPassword: 'user-visible-secret', status: '待处理', operator: ''
  })
  const row = (await request('review', admin)).records[0]
  assert.equal(row.status, '待处理')
  const visible = (await request('review', reader)).records[0]
  assert.equal(visible.demoPassword, 'user-visible-secret')
  assert.equal(visible.version, row.version)

  await request('review/update', reader, {
    id: row.id, version: row.version, source: 'demo', status: '已成交', operator: '客服', price: 999
  }, 403)
  await request('review/update', reader, {
    id: row.id, version: row.version, source: 'demo', status: '待处理', operator: '客服'
  }, 400)
  await request('review/update', reader, {
    id: row.id, version: row.version, source: 'demo', status: '已成交', operator: ''
  }, 400)
  await request('review/update', reader, {
    id: row.id, version: row.version, source: 'demo', status: '已成交', operator: '客服',
    qq: '123456', note: '已联系'
  })

  const done = (await request('review', reader)).records[0]
  assert.equal(done.status, '已成交')
  assert.equal(done.operator, '客服')
  assert.equal(done.qq, '123456')
  assert.equal(done.note, '已联系')
  await request('review/update', reader, {
    id: row.id, version: done.version, source: 'demo', status: '交易中', operator: '客服'
  }, 409)
  await request('review/operators', reader, { name: '客服' }, 403)
  await request('review/operators/delete', reader, { name: '客服' }, 403)
})

test('管理员修改或清空核单密码，普通用户可查看，修改备注不覆盖密码', async t => {
  const { request, dir, admin, reader } = await fixture(t)
  const first = async () => (await request('review', admin)).records[0]
  const save = async (changes, cookie = admin, expected = 200) => {
    const { id, version } = await first()
    return request('review/update', cookie, { id, version, source: 'demo', ...changes }, expected)
  }
  const password = ' ' + randomUUID() + ' '
  await save({ account_password: password }, reader, 403)
  await save({ account_password: 'x'.repeat(129) }, admin, 400)
  await save({ account_password: password })
  await save({ note: '备注修改' })
  assert.equal((await first()).demoPassword, password)
  const db = new DatabaseSync(join(dir, 'console.sqlite'), { readOnly: true })
  const { patch } = db.prepare('SELECT patch FROM revisions').get()
  db.close()
  assert.ok(!patch.includes(password.trim()))
  const visible = (await request('review', reader)).records[0]
  assert.equal(visible.demoPassword, password)
  assert.ok(!('sealedPassword' in visible))
  await save({ account_password: '' })
  assert.ok(!(await first()).demoPassword)
  await save({ account: 'changed', account_password: 'new-value' })
  assert.equal((await first()).demoPassword, 'new-value')
  await save({ account: 'another' })
  assert.ok(!(await first()).demoPassword)
})

test('普通用户处理 runner 核单时仅回写状态', async t => {
  const writes = []
  const row = { id: 'r1', product: 'old', price: 88, time: 1000, updated: 1000, status: '待处理',
    game: '三角洲行动', platform: '螃蟹', type: '个人号', account: 'sample', account_password: 'runner-secret',
    title: '商品信息', operator: '', qq: '', note: '' }
  const runner = await listen(t, async (req, res) => {
    assert.equal(req.headers.cookie, undefined)
    res.setHeader('content-type', 'application/json')
    if (req.url === '/api/review') return res.end(JSON.stringify({ records: [row], operators: [] }))
    assert.equal(req.url, '/api/review/update')
    let data = ''
    for await (const chunk of req) data += chunk
    const parsed = JSON.parse(data)
    writes.push(parsed)
    Object.assign(row, parsed)
    res.end('{"ok":true}')
  })
  const { reader, request } = await fixture(t, runner)
  const { source, records } = await request('review', reader)
  const current = records[0]
  assert.equal(current.account_password, 'runner-secret')
  await request('review/update', reader, {
    id: current.id, version: current.version, source, status: '交易中', operator: '客服',
    qq: '123456', note: '已联系'
  })
  assert.deepEqual(writes, [{ id: 'r1', status: '交易中', operator: '客服', qq: '123456', note: '已联系' }])
  const saved = (await request('review', reader)).records[0]
  assert.equal(saved.status, '交易中')
  assert.equal(saved.qq, '123456')
  assert.equal(saved.note, '已联系')
  await request('review/update', reader, {
    id: current.id, version: current.version + 1, source, status: '已成交', operator: '客服'
  }, 409)
})

test('模拟 runner：仅首次处理回写核单，后续修订不改原流水', async t => {
  const writes = []
  const row = { id: 'stable', product: 'old', price: 88, time: 1000, status: '待处理',
    account: 'sample', account_password: 'demo-only', title: '商品信息' }
  const runner = await listen(t, async (req, res) => {
    assert.equal(req.headers.cookie, undefined)
    res.setHeader('content-type', 'application/json')
    if (req.url === '/api/status') return res.end('{"ready":true}')
    if (req.url === '/api/review') return res.end(JSON.stringify({ records: [row] }))
    assert.equal(req.url, '/api/review/update')
    let data = ''
    for await (const chunk of req) data += chunk
    writes.push(JSON.parse(data))
    Object.assign(row, writes[0])
    res.end('{"ok":true}')
  })
  const { admin, reader, request } = await fixture(t, runner)
  assert.equal((await request('status', admin)).ready, true)
  const { source, records } = await request('review', admin)
  assert.equal(records[0].account_password, row.account_password)
  assert.equal(records[0].title, row.title)
  await request('review/update', admin, { ...records[0], source, price: 99, operator: '管理员', status: '交易中', account_password: 'edited' })
  const next = (await request('review', admin)).records[0]
  assert.equal(next.account_password, 'edited')
  assert.equal(row.account_password, 'demo-only')
  await request('review/update', admin, { ...next, source, status: '未成交', note: '更正' })
  const saved = (await request('review', reader)).records[0]
  assert.equal(saved.account_password, 'edited')
  assert.equal(saved.status, '未成交')
  assert.equal(saved.price, 99)
  assert.equal(row.price, 88)
  await request('review/update', admin, { ...saved, source, account_password: '' })
  const cleared = (await request('review', admin)).records[0]
  assert.ok(!cleared.account_password)
  await request('review/update', admin, { ...cleared, source, account: 'new-account' })
  assert.ok(!('account_password' in (await request('review', admin)).records[0]))
  assert.deepEqual(writes, [{ id: 'stable', status: '交易中', operator: '管理员', qq: '', note: '' }])
})
