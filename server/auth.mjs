import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const lifetime = 12 * 3600
const random = () => randomBytes(32).toString('hex')
const digest = token => createHash('sha256').update(token).digest('hex')

export function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

export function setupAuth(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','user'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
  `)
  // 仅首次建库写入初始账号。只保存 salt:scrypt，不将口令放入前端。
  if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
    const seed = db.prepare('INSERT INTO users(username,password,role) VALUES (?,?,?)')
    db.exec('BEGIN')
    seed.run('admin', '11c32bed993566b6d85dacef7127d6ec:987c467aa245e8be4915653f19e05fbe02d8a41b5910c98d10c9f875d15c793a6149a011654b627d0bc9eab31bd0ece91d1594c1ca5cd1e9dbed0ae5243ee61f', 'admin')
    seed.run('user', '90846885d63b6f6175a6fd97564bbcd9:ef560b6da125bb6e4fa78511711e79654325f4f1e7d84678e703b8163930520db88005bddbf9f0f59828065706999e321bc2e0555335f8214648ecef0fd8b63e', 'user')
    db.exec('COMMIT')
  }

  function session(req) {
    const token = req.headers.cookie?.match(/(?:^|;\s*)pxb_sid=([a-f0-9]{64})(?:;|$)/)?.[1]
    const key = digest(token || '')
    const user = db.prepare(`SELECT id, username, role FROM users JOIN sessions ON user_id=id
      WHERE token=? AND expires>?`).get(key, Date.now())
    return { key, user }
  }

  function setSession(req, res, id) {
    db.prepare('DELETE FROM sessions WHERE token=? OR expires<=?').run(session(req).key, Date.now())
    const token = id ? random() : ''
    if (id) db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), id, Date.now() + lifetime * 1000)
    const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https'
    res.setHeader('Set-Cookie', 'pxb_sid=' + token + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' +
      (id ? lifetime : 0) + (secure ? '; Secure' : ''))
  }

  async function login(req, res, { username, password }) {
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 128)
      fail(400, '请输入账号和密码')
    const row = db.prepare('SELECT * FROM users WHERE username=?').get(username.trim())
    const [salt, hash] = (row?.password || ':').split(':')
    const actual = await derive(password, salt, 64)
    if (!row || !timingSafeEqual(actual, Buffer.from(hash, 'hex')) ||
      !db.prepare('SELECT 1 FROM users WHERE id=? AND password=? AND username=?').get(row.id, row.password, row.username))
      fail(401, '账号或密码错误')
    setSession(req, res, row.id)
    return { ok: true }
  }

  async function saveUser(id, { username, password = '' }) {
    const name = typeof username === 'string' && username.trim()
    if (!name || !/^[\p{L}\p{N}_.-]{1,32}$/u.test(name)) fail(400, '账号限 1–32 位中英文、数字、点、下划线或短横线')
    if (typeof password !== 'string' || ((!id || password) && (password.trim().length < 8 || password.length > 128)))
      fail(400, '密码长度应为 8–128 位')
    const salt = random()
    const value = password ? salt + ':' + (await derive(password, salt, 64)).toString('hex') : null
    if (db.prepare('SELECT id FROM users WHERE username=? AND id<>?').get(name, id)) fail(409, '账号已存在')
    if (!id) {
      db.prepare("INSERT INTO users(username,password,role) VALUES (?,?,'user')").run(name, value)
    } else {
      const result = db.prepare('UPDATE users SET username=?, password=coalesce(?,password) WHERE id=?').run(name, value, id)
      if (!result.changes) fail(404, '用户不存在')
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(id)
    }
    return { ok: true }
  }

  return { session, login, saveUser, logout: (req, res) => setSession(req, res, null),
    users: () => db.prepare('SELECT id, username, role FROM users ORDER BY id').all() }
}
