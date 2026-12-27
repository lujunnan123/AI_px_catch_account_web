import { http } from './core.js'

// 身份只来自服务端。切换账号时重建应用，清掉旧角色的 Pinia 状态和轮询。
export let currentUser = null
export let isAdmin = false
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pxb-auth') : null

export async function restoreSession() {
  try {
    const session = await http('GET', '/api/auth/session')
    currentUser = session.user || null
    isAdmin = currentUser?.role === 'admin'
  } catch {
    currentUser = null
    isAdmin = false
  }
  if (currentUser) {
    window.addEventListener('focus', async () => {
      try {
        const { user } = await http('GET', '/api/auth/session')
        if (currentUser.id !== user?.id || currentUser.role !== user?.role) location.reload()
      } catch { /* 网络中断时保留页面，由服务端校验每次请求 */ }
    })
  }
  if (channel) channel.onmessage = () => location.reload()
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload() })
}

export function refreshIdentity() {
  channel?.postMessage('changed')
  location.reload()
}

export async function login(username, password) {
  const result = await http('POST', '/api/auth/login', { username, password })
  if (!result.ok) throw new Error('登录服务不可用')
  refreshIdentity()
}

export async function logout() {
  await http('POST', '/api/auth/logout', {})
  refreshIdentity()
}
