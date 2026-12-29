import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { setupAuth, fail } from './auth.mjs'
import { setupReview } from './review.mjs'

async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 32768) fail(413, '提交内容过大')
    chunks.push(chunk)
  }
  let body
  try { body = JSON.parse(Buffer.concat(chunks).toString()) } catch { fail(400, '请求格式错误') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, '请求格式错误')
  return body
}

// 仅供管理员访问固定 runner，不转发登录 Cookie 或上游 Set-Cookie。
async function proxy(req, res, runner) {
  const target = new URL(req.url, runner)
  if (target.origin !== runner.origin || !target.pathname.startsWith('/api/')) fail(400, '接口路径无效')
  const response = await fetch(target, {
    method: req.method, redirect: 'manual', signal: AbortSignal.timeout(180000),
    headers: { 'Content-Type': 'application/json' },
    ...(req.method !== 'GET' && { body: req, duplex: 'half' })
  })
  res.statusCode = response.status
  for (const key of ['content-type', 'content-disposition']) {
    if (response.headers.has(key)) res.setHeader(key, response.headers.get(key))
  }
  if (response.body) await pipeline(Readable.fromWeb(response.body), res)
  else res.end()
}

export function createGateway({
  dir = process.env.PXB_DATA_DIR || '.pxb-data',
  runner = new URL(process.env.PXB_RUNNER_URL || 'http://127.0.0.1:8770'),
  allowDemo = false, demo = process.env.PXB_DEMO === '1'
} = {}) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dir, 'console.sqlite'))
  db.exec('PRAGMA busy_timeout=3000')
  const auth = setupAuth(db)
  const review = setupReview(db, { dir, runner, allowDemo, demo })

  async function handle(req, res, next) {
   if (req.method === 'GET' && req.url.split('?')[0] === '/openapi.json') {
	  res.setHeader('Content-Type', 'application/json; charset=utf-8')
	  return res.end(JSON.stringify({
		openapi: '3.0.0',
		paths: {
		  '/api/status': { get: {} },
		  '/api/auth/session': { get: {} },
		  '/api/auth/login': { post: {} },
		  '/api/auth/logout': { post: {} }
		}
	  }))
	}
    const path = req.url.split('?')[0]
    const get = req.method === 'GET'
    const post = req.method === 'POST'
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    const send = result => res.end(JSON.stringify(result))
    try {
      if (req.headers['sec-fetch-site'] === 'cross-site' ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)) fail(403, '仅允许同源访问')
      if (!get && !post) fail(405, '请求方式不支持')
      if (post && !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, '仅支持 JSON')
      const { user } = auth.session(req)
      if (get && path === '/api/auth/session') return send({ user: user || null })
      if (post && path === '/api/auth/login') return send(await auth.login(req, res, await readJson(req)))
      if (post && path === '/api/auth/logout') {
        auth.logout(req, res)
        return send({ ok: true })
      }
      if (!user) {
        res.setHeader('X-Session-Expired', '1')
        fail(401, '请重新登录')
      }
      const admin = user.role === 'admin'
      if (get && path === '/api/review') return send(await review.list())
      if (post && path === '/api/review/update') {
        const body = await readJson(req)
        return send(admin ? await review.write('/update', body) : await review.updateStatus(body))
      }
      if (!admin) fail(403, '需要管理员权限')
      if (get && path === '/api/admin/users') return send({ users: auth.users() })
      const account = path.match(/^\/api\/admin\/users(?:\/([1-9]\d*))?$/)
      if (post && account) return send(await auth.saveUser(Number(account[1] || 0), await readJson(req)))
      if (post && /^\/api\/review\/(operators|operators\/delete)$/.test(path))
        return send(await review.write(path.slice('/api/review'.length), await readJson(req)))
      if (demo || /^\/api\/(auth|admin|review)(\/|$)/.test(path)) fail(404, '接口不存在')
      await proxy(req, res, runner)
    } catch (err) {
      if (res.headersSent) return res.destroy()
      res.statusCode = err.status || 502
      send({ ok: false, msg: err.status ? err.message : '服务暂不可用，请检查服务连接' })
    }
  }
  return { handle, close: () => db.close() }
}
