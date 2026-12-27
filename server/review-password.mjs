import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// 核单密码需向管理员回显，不能使用登录账号的单向哈希。
export function reviewPasswords(dir, db) {
  const path = join(dir, 'review-password.key')
  if (!existsSync(path)) {
    if (db.prepare("SELECT 1 FROM revisions WHERE json_extract(patch, '$.sealedPassword') IS NOT NULL LIMIT 1").get()) {
      throw new Error('核单密码密钥丢失，请从备份恢复 review-password.key')
    }
    writeFileSync(path, randomBytes(32), { mode: 0o600, flag: 'wx' })
  }
  const key = readFileSync(path)
  if (key.length !== 32) throw new Error('核单密码密钥格式错误')
  const context = (source, id, account) => Buffer.from(JSON.stringify([source, id, account]))
  return {
    seal(source, id, account, password) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(context(source, id, account))
      const data = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()])
      return { account, value: Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64') }
    },
    open(source, id, sealed) {
      const bytes = Buffer.from(sealed.value, 'base64')
      const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
      cipher.setAAD(context(source, id, sealed.account))
      cipher.setAuthTag(bytes.subarray(12, 28))
      return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8')
    }
  }
}
