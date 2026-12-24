/* ============================================================
   px_catch_account 管理台 · 核心（工具 / Toast / 弹窗 / 本地存储 / API / 主题）
   Vue 3 版：原先的 window.PXB 命名空间改成 ES Module 导出
   ============================================================ */
import { reactive, ref } from 'vue'

export const VERSION = '2.0.0'

/* ---------------- 基础工具 ---------------- */
export function pad(n) {
  return String(n).padStart(2, '0')
}
export function fmtTime(d) {
  d = d ? new Date(d) : new Date()
  return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
}
export function fmtDateTime(d) {
  d = d ? new Date(d) : new Date()
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + fmtTime(d)
}
export function fmtDur(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0))
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  if (h) return h + 'h ' + pad(m) + 'm'
  if (m) return m + 'm ' + pad(s) + 's'
  return s + 's'
}
export function fmtMoney(v) {
  const n = Number(v)
  if (!isFinite(n)) return '-'
  return '¥' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}
export function fmtNum(v) {
  const n = Number(v)
  if (!isFinite(n)) return '-'
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}
export function debounce(fn, ms) {
  let t = null
  return function () {
    const a = arguments
    const self = this
    clearTimeout(t)
    t = setTimeout(function () {
      fn.apply(self, a)
    }, ms || 200)
  }
}
export function uid() {
  return 'id_' + Math.random().toString(36).slice(2, 10)
}
export function deepClone(o) {
  return JSON.parse(JSON.stringify(o))
}
/* 深合并：对象递归合并，数组 / 标量直接覆盖（服务器 config 覆盖本地默认值） */
export function deepMerge(base, over) {
  if (over === undefined) return base
  if (base === null || typeof base !== 'object' || Array.isArray(base)) return over
  if (over === null || typeof over !== 'object' || Array.isArray(over)) return over
  const out = {}
  Object.keys(base).forEach(function (k) {
    out[k] = base[k]
  })
  Object.keys(over).forEach(function (k) {
    if (over[k] === undefined) return
    out[k] = Object.prototype.hasOwnProperty.call(base, k) ? deepMerge(base[k], over[k]) : over[k]
  })
  return out
}
export function pick(obj, path, def) {
  let cur = obj
  const parts = String(path).split('.')
  for (let i = 0; i < parts.length; i++) {
    if (cur == null) return def
    cur = cur[parts[i]]
  }
  return cur === undefined ? def : cur
}
export function setPath(obj, path, val) {
  const parts = String(path).split('.')
  let cur = obj
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {}
    cur = cur[parts[i]]
  }
  cur[parts[parts.length - 1]] = val
  return obj
}
export function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  setTimeout(function () {
    URL.revokeObjectURL(a.href)
    a.remove()
  }, 500)
}
export function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(function () {
        return true
      })
      .catch(function () {
        return false
      })
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return Promise.resolve(ok)
  } catch (e) {
    return Promise.resolve(false)
  }
}

/* ---------------- Toast（响应式，由 ToastHost.vue 渲染） ---------------- */
export const toasts = reactive([])
let toastSeq = 0
export function toast(msg, kind, ms) {
  const id = ++toastSeq
  toasts.push({ id, msg: String(msg), kind: kind || '', out: false })
  setTimeout(function () {
    const it = toasts.find(function (x) {
      return x.id === id
    })
    if (it) it.out = true
    setTimeout(function () {
      const i = toasts.findIndex(function (x) {
        return x.id === id
      })
      if (i >= 0) toasts.splice(i, 1)
    }, 220)
  }, ms || 3000)
}

/* ---------------- 确认弹窗（由 ModalHost.vue 渲染） ---------------- */
export const dialog = reactive({
  open: false,
  title: '',
  text: '',
  okText: '确定',
  cancelText: '取消',
  danger: false,
  resolve: null
})
export function confirmDialog(title, text, danger) {
  return new Promise(function (resolve) {
    dialog.title = title || '确认'
    dialog.text = text || ''
    dialog.okText = '确定'
    dialog.cancelText = '取消'
    dialog.danger = !!danger
    dialog.resolve = resolve
    dialog.open = true
  })
}
export function closeDialog(ok) {
  const r = dialog.resolve
  dialog.resolve = null
  dialog.open = false
  if (r) r(!!ok)
}

/* ---------------- 本地存储 ---------------- */
export const STORE_KEY = 'pxb_admin_v1'
export function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}
  } catch (e) {
    return {}
  }
}
export function saveStore(patch) {
  const cur = loadStore()
  const next = Object.assign({}, cur, patch || {})
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next))
  } catch (e) {
    /* 忽略配额错误 */
  }
  return next
}
export function resetStore() {
  try {
    localStorage.removeItem(STORE_KEY)
  } catch (e) {
    /* ignore */
  }
}

/* ---------------- API 适配层 ----------------
   真实后端：同源（或 window.PXB_API_BASE）FastAPI
   提供：/api/status /api/pause /api/resume /api/order/{pid} /api/pay/{oid}
   其余扩展接口（/api/config /api/accounts ...）后端暂无 → 自动降级 Mock
*/
export const api = reactive({ online: false, lastProbe: 0, probing: false, lastError: '', lastErrorStatus: 0 })
let apiBase = (typeof window !== 'undefined' && window.PXB_API_BASE) || ''
apiBase = String(apiBase).replace(/\/$/, '')

export function apiBaseGet() {
  return apiBase
}
export function apiBaseSet(v) {
  apiBase = String(v || '').replace(/\/$/, '')
  return apiBase
}
export function http(method, path, body) {
  const opt = { method: method, headers: { 'Content-Type': 'application/json' }, cache: 'no-store' }
  if (body !== undefined) opt.body = JSON.stringify(body)
  return fetch(apiBase + path, opt).then(async function (r) {
    if (!r.ok) {
      let msg = 'HTTP ' + r.status
      try {
        const ct = r.headers.get('content-type') || ''
        if (ct.indexOf('json') >= 0) {
          const j = await r.json()
          const d = j && (j.detail || j.msg || j.message)
          if (typeof d === 'string' && d.trim()) msg = 'HTTP ' + r.status + '：' + d
          else if (d) msg = 'HTTP ' + r.status + '：' + JSON.stringify(d)
        }
      } catch (e) {
        /* 保留 HTTP 状态信息 */
      }
      const err = new Error(msg)
      err.status = r.status
      throw err
    }
    const ct = r.headers.get('content-type') || ''
    return ct.indexOf('json') >= 0 ? r.json() : r.text()
  })
}
export function probe() {
  if (api.probing) return Promise.resolve(api.online)
  api.probing = true
  return http('GET', '/api/status')
    .then(function (j) {
      api.online = !!(j && typeof j === 'object')
      api.lastProbe = Date.now()
      api.probing = false
      return api.online
    })
    .catch(function () {
      api.online = false
      api.lastProbe = Date.now()
      api.probing = false
      return false
    })
}

/* ---------------- 主题（浅色 / 深色） ---------------- */
export const THEME_KEY = 'pxb_theme'
export const theme = reactive({ value: 'light' })

export function getTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'
  } catch (e) {
    return 'light'
  }
}
export function applyTheme(t) {
  t = t === 'dark' ? 'dark' : 'light'
  document.documentElement.setAttribute('data-theme', t)
  theme.value = t
  return t
}
export function setTheme(t) {
  t = applyTheme(t)
  try {
    localStorage.setItem(THEME_KEY, t)
  } catch (e) {
    /* ignore */
  }
  return t
}
export function toggleTheme() {
  return setTheme(getTheme() === 'dark' ? 'light' : 'dark')
}

/* 旧版全局命名空间保留一个只读引用，方便调试（可选） */
if (typeof window !== 'undefined') {
  window.PXB_VERSION = VERSION
}

export const util = {
  pad,
  fmtTime,
  fmtDateTime,
  fmtDur,
  fmtMoney,
  fmtNum,
  debounce,
  uid,
  deepClone,
  pick,
  setPath,
  download,
  copyText
}

export default { util, toast, confirmDialog }
