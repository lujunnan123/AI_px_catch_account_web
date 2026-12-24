<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app.js'
import { api, fmtMoney, fmtNum, fmtTime, toast } from '../lib/core.js'
import { classifyEvent } from '../lib/eventClass.js'
import PageHead from '../components/PageHead.vue'
import StatCard from '../components/StatCard.vue'
import FormField from '../components/FormField.vue'
import MoneyInput from '../components/MoneyInput.vue'
import SwitchRow from '../components/SwitchRow.vue'

const store = useAppStore()
const router = useRouter()
const rt = store.runtime
const invalidPrices = computed(() => Number(store.config.target.price_min) > Number(store.config.target.price_max))

/* 代理提取 URL → IP 时效（秒）。移植自 pxb7/net/proxypool.py::ttl_from_api：
   只有 time 参数按「分钟」解释（time=30 → 1800s），其它参数名按秒。 */
function ttlFromApi(apiUrl) {
  try {
    const s = String(apiUrl || '')
    const qi = s.indexOf('?')
    if (qi < 0) return null
    const qs = s.slice(qi + 1).split('#')[0].split('&')
    const q = {}
    qs.forEach(function (kv) {
      const i = kv.indexOf('=')
      if (i < 0) return
      const k = decodeURIComponent(kv.slice(0, i))
      if (!(k in q)) q[k] = decodeURIComponent(kv.slice(i + 1))
    })
    const keys = ['time', 'ttl', 'expire', 'valid', 'life', 'minute', 'min', 'duration', 'alive']
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]
      if (!(k in q) || q[k] === '') continue
      const v = parseFloat(q[k])
      if (!isFinite(v) || v <= 0) continue
      if (k === 'time' && v < 1000) return v * 60
      return v
    }
  } catch (e) {
    /* ignore */
  }
  return null
}

/* 登录区：ANY 在配置里存成空串（与原程序 GUI 一致） */
const LOGIN_FILTERS = ['ANY', 'QQ', '微信', 'STEAM']
const loginFilter = computed({
  get: function () {
    const lf = String(store.config.target.login_filter || '')
    if (lf === 'ANY' || !lf) return 'ANY'
    return LOGIN_FILTERS.indexOf(lf) >= 0 ? lf : 'ANY'
  },
  set: function (v) {
    store.config.target.login_filter = v === 'ANY' ? '' : v
  }
})

const fm = computed(function () {
  return String(store.config.poll.fetch_mode || 'browser')
})
const mk = computed(function () {
  if (fm.value === 'unlimited') return 'unlimited'
  return fm.value === 'http' || fm.value === 'interleave' ? 'interleave' : 'browser'
})
function ensureModeBlock(key) {
  const p = store.config.poll
  if (!p[key] || typeof p[key] !== 'object' || Array.isArray(p[key])) p[key] = {}
  return p[key]
}
function ensureProxyPool() {
  if (!store.config.proxy || typeof store.config.proxy !== 'object') store.config.proxy = {}
  if (!store.config.proxy.pool || typeof store.config.proxy.pool !== 'object') store.config.proxy.pool = {}
  return store.config.proxy.pool
}
const mSess = computed(function () {
  const c = store.config
  const block = c.poll[mk.value] || {}
  const v = block.sessions
  if (v !== undefined && v !== null && v !== '') return v
  return (c.proxy.pool && c.proxy.pool.sessions) || 3
})
const mTtl = computed(function () {
  const c = store.config
  const block = c.poll[mk.value] || {}
  return block.ttl_sec || (c.proxy.pool && c.proxy.pool.ttl_sec) || 0
})
const mInterval = computed(function () {
  const c = store.config
  const block = c.poll[mk.value] || {}
  const v = block.interval_ms
  return v !== undefined && v !== null && v !== '' ? v : (c.poll.interval_ms ?? 1400)
})
const mPageSize = computed(function () {
  const c = store.config
  const block = c.poll[mk.value] || {}
  const v = block.page_size
  return v !== undefined && v !== null && v !== '' ? v : (c.poll.page_size ?? 16)
})

/* 会话数：读取当前抓取方式的实际值；浏览器/交错模式仍保持“共同参数”写入两段。 */
const sessionModel = computed({
  get: function () { return mSess.value },
  set: function (v) {
    const n = Number(v)
    if (!Number.isFinite(n) || n < 1) return
    const p = store.config.poll
    ensureModeBlock(mk.value).sessions = n
    if (mk.value !== 'unlimited') {
      ensureModeBlock('browser').sessions = n
      ensureModeBlock('interleave').sessions = n
    }
    ensureProxyPool().sessions = n
  }
})

/* IP 有效期：所有模式共用同一个值，0 表示自动解析。 */
const ttlModel = computed({
  get: function () { return mTtl.value },
  set: function (v) {
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0) return
    ;['browser', 'interleave', 'unlimited'].forEach(function (k) {
      ensureModeBlock(k).ttl_sec = n
    })
    ensureProxyPool().ttl_sec = n
  }
})

/* 轮询间隔：读取当前模式的实际值，写入当前模式 + 顶层兜底。 */
const intervalModel = computed({
  get: function () { return mInterval.value },
  set: function (v) {
    const n = Number(v)
    if (!Number.isFinite(n) || n < 1) return
    const p = store.config.poll
    ensureModeBlock(mk.value).interval_ms = n
    p.interval_ms = n
    if (mk.value !== 'unlimited') {
      ensureModeBlock('browser').interval_ms = n
      ensureModeBlock('interleave').interval_ms = n
    }
  }
})

/* 每页条数：读取当前模式的实际值，写入当前模式 + 顶层兜底。 */
const pageSizeModel = computed({
  get: function () { return mPageSize.value },
  set: function (v) {
    const n = Number(v)
    if (!Number.isFinite(n) || n < 1) return
    const p = store.config.poll
    ensureModeBlock(mk.value).page_size = n
    p.page_size = n
    if (mk.value !== 'unlimited') {
      ensureModeBlock('browser').page_size = n
      ensureModeBlock('interleave').page_size = n
    }
  }
})
const apiText = computed(function () {
  return (store.config.proxy.pool && store.config.proxy.pool.api) || ''
})
const ttlHint = computed(function () {
  const m = Number(mTtl.value) || 0
  if (m) return '手填 ' + m + 's（' + Math.round(m / 60) + ' 分钟）'
  const autoTtl = ttlFromApi(apiText.value)
  if (autoTtl) return '自动：' + Math.round(autoTtl) + 's（' + Math.round(autoTtl / 60) + ' 分钟）'
  return 'URL 无时效参数 → 请手填'
})

const lanes = computed(function () {
  return Array.isArray(rt.lanes) ? rt.lanes : []
})
const lanesReady = computed(function () {
  return lanes.value.filter(function (l) { return l && l.ready }).length
})

const monitorEvents = computed(function () {
  const out = []
  const rows = Array.isArray(store.events) ? store.events : []
  rows.forEach(function (e) {
    const c = classifyEvent(e)
    if (c.scope === 'monitor') out.push(Object.assign({}, e, c))
  })
  return out
})
function listingBase(p) {
  if (p && (p.base_status === 'old' || p.base_status === 'new')) return p.base_status
  return p && p.status === 'old' ? 'old' : 'new'
}
function listingHit(p) {
  return !!(p && (p.hit || p.status === 'hit'))
}
function listingProfit(p) {
  if (p && typeof p.profit === 'number') return p.profit
  if (p && typeof p.estimate === 'number' && typeof p.price === 'number') return p.estimate - p.price
  return null
}
function listingInfo(p) {
  if (!p) return '--'
  const title = p.name || p.title || ''
  const attrs = Array.isArray(p.attrs) ? p.attrs.filter(Boolean) : []
  const text = attrs.length ? title + ' · ' + attrs.join(' · ') : title
  return text || '--'
}
async function clearEvents() {
  if (api.online) {
    const r = await store.clearLogs()
    if (r && r.ok !== false) store.events = []
    return
  }
  store.events.length = 0
  store.persist()
}

/* 进入监控页时，如果已连上后端就把服务器 config.yaml 读进来 */
const saving = ref(false)
const reading = ref(false)
onMounted(async function () {
  if (api.online) await store.loadConfig()
})
async function reloadConfig() {
  if (reading.value) return
  reading.value = true
  try {
    const ok = await store.loadConfig()
    toast(ok ? '已从服务器读取配置' : '未连接服务器，保留本地配置', ok ? 'ok' : 'warn')
  } finally {
    reading.value = false
  }
}
async function saveMonitorConfig() {
  if (invalidPrices.value || saving.value) return
  saving.value = true
  try {
    await store.saveConfig()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHead title="监控" desc="目标筛选 / 轮询参数 / 最新上架 / 事件流"></PageHead>

    <div class="grid cols-2 monitor-panels">
      <form class="card monitor-params" @submit.prevent="saveMonitorConfig">
        <div class="card-head">
          <h3>监控参数</h3>
          <div class="spacer"></div>
          <button type="button" class="btn ghost sm" :disabled="reading" title="从服务器 config.yaml 重新读取" @click="reloadConfig">{{ reading ? '读取中…' : '↻ 读取服务器' }}</button>
          <button type="submit" class="btn ghost sm" :disabled="invalidPrices || saving">{{ saving ? '保存中…' : '💾 保存配置' }}</button>
        </div>
        <div class="card-body param-grid">
          <label for="game-id">游戏ID</label>
          <input id="game-id" class="input mono" type="number" required min="1" max="999999" v-model.number="store.config.target.game_id" />
          <label for="login-filter">登录区</label>
          <select id="login-filter" class="select" v-model="loginFilter">
            <option v-for="o in LOGIN_FILTERS" :key="o" :value="o">{{ o }}</option>
          </select>

          <label for="price-min">价格下限 ¥</label>
          <MoneyInput id="price-min" v-model="store.config.target.price_min" />
          <label for="price-max">价格上限 ¥</label>
          <MoneyInput id="price-max" v-model="store.config.target.price_max" :aria-invalid="invalidPrices" />
          <div v-if="invalidPrices" class="price-error" role="alert">价格上限不能低于价格下限</div>

          <label for="interval">轮询间隔</label>
          <div class="input with-unit">
            <input id="interval" class="mono" type="number" required min="200" max="60000" v-model.number="intervalModel" />
            <span>ms</span>
          </div>
          <label for="page-size">每页条数</label>
          <input id="page-size" class="input mono" type="number" required min="1" max="30" v-model.number="pageSizeModel" />

          <label for="l3-rounds">L3 每几轮翻一次<span>（不限量模式）</span></label>
          <div class="input with-unit">
            <input id="l3-rounds" class="mono" type="number" required min="1" max="100" v-model.number="store.config.poll.unlimited.l3_every_n_rounds" />
            <span>轮</span>
          </div>
          <label for="list-window">只显示上架</label>
          <div class="input with-unit" title="只显示最近 N 分钟内的上架记录，0 为不限">
            <input id="list-window" class="mono" type="number" required min="0" max="240" v-model.number="store.config.poll.list_window_minutes" />
            <span>分钟</span>
          </div>

          <label for="min-profit">下单利润金额 ¥</label>
          <MoneyInput id="min-profit" v-model="store.config.order.min_profit" aria-describedby="profit-hint" />
          <div id="profit-hint" class="profit-hint dim">
            预估利润须大于此金额。<span class="nowrap">是否下单由<router-link to="/order">「下单支付」</router-link>页控制。</span>
          </div>
        </div>
      </form>

      <!-- 代理池与统计 —— 字段与选项严格照搬桌面端 studio.py 的「代理池」组 + 「统计」组 -->
      <div class="card">
        <div class="card-head">
          <h3>代理池与统计</h3>
          <div class="spacer"></div>
          <span class="head-stat">
            轮次 {{ fmtNum(rt.rounds) }} ｜ 命中 {{ fmtNum(rt.hits) }} ｜ 错误 {{ fmtNum(rt.errors) }} ｜ 上次 {{ rt.roundMs || 0 }}ms ｜ 去重 {{ fmtNum(rt.seen || 0) }}
          </span>
        </div>
        <div class="card-body">
          <div class="lanes-top">
            <StatCard
              label="就绪席位"
              :value="lanesReady + ' / ' + lanes.length"
              sub="爬虫代理"
              :cls="lanes.length && lanesReady === lanes.length ? 'ok' : 'warn'"
            />
            <div class="lanes-list">
              <template v-if="lanes.length">
                <div v-for="(l, i) in lanes" :key="i" class="lane">
                  <span class="lane-name mono">{{ (l && l.name) || '-' }}</span>
                  <span class="lane-ip mono">{{ (l && l.proxy) || '直连' }}</span>
                  <span v-if="l && l.ms" class="lane-ms mono">{{ Math.round(l.ms) }}ms</span>
                  <span class="badge" :class="l && l.ready ? 'ok' : 'warn'">{{ l && l.ready ? '就绪' : '预热中' }}</span>
                </div>
              </template>
              <div v-else class="dim2 small">暂无 lane 数据</div>
            </div>
          </div>
          <div class="divider"></div>
          <div class="form-grid">
            <FormField label="提取接口" :span="true">
              <input class="input mono" v-model="store.config.proxy.pool.api" placeholder="代理提取 API 链接" />
            </FormField>
            <FormField label="会话数" hint="范围 1 ~ 10">
              <input class="input mono" type="number" min="1" max="10" v-model.number="sessionModel" />
            </FormField>
            <FormField label="IP 有效期" :hint="'0 = 自动解析 · ' + ttlHint">
              <input class="input mono" type="number" min="0" max="7200" step="60" v-model.number="ttlModel" />
            </FormField>
            <FormField label="抓取方式">
              <select class="select" v-model="store.config.poll.fetch_mode">
                <option value="browser">按量计算模式（浏览器）</option>
                <option value="http">多线程交错模式（3 会话轮转）</option>
                <option value="unlimited">不限量套餐（3 层 + 每 IP 24 次换）</option>
              </select>
            </FormField>
          </div>
          <SwitchRow
            v-model="store.config.poll.use_proxy"
            title="启用代理"
            desc="只影响监控爬虫是否走代理；下单席位（预热池）的代理由 order_proxy 段独立控制"
          />
        </div>
      </div>
    </div>

    <!-- 最新上架 -->
    <div class="card mt-2">
      <div class="card-head">
        <h3>最新上架（实时）</h3>
        <div class="spacer"></div>
        <span class="sub">{{ store.products.length }} 条</span>
        <button class="btn ghost sm" @click="router.push('/estimate')">去估价 →</button>
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>上架时间</th><th>编号</th><th>商品信息</th><th class="num">挂售价</th><th class="num">估价</th><th class="num">利润</th><th>状态</th></tr></thead>
          <tbody>
            <template v-if="store.products.length">
              <tr v-for="p in store.products" :key="p.id || p.pid">
                <td class="mono dim">
                  <template v-if="p.time">{{ fmtTime(p.time) }}<span v-if="p.time_fallback" title="未取到 shelveUpTime，使用 createTime 计算">*</span></template>
                  <template v-else>--</template>
                </td>
                <td class="mono">{{ p.no || '--' }}</td>
                <td class="product-info-cell">
                  <div class="product-info-text" :title="listingInfo(p)">{{ listingInfo(p) }}</div>
                </td>
                <td class="num">{{ fmtMoney(p.price) }}</td>
                <td class="num">{{ p.estimate == null ? '--' : fmtMoney(p.estimate) }}</td>
                <td class="num" :style="listingProfit(p) > 0 ? { color: 'var(--ok)' } : listingProfit(p) < 0 ? { color: 'var(--bad)' } : null">
                  {{ listingProfit(p) == null ? '--' : fmtMoney(listingProfit(p)) }}
                </td>
                <td>
                  <span class="badge" :class="listingBase(p) === 'old' ? '' : 'acc'">
                    {{ listingBase(p) === 'old' ? '老货' : '新上架' }}
                  </span>
                  <span v-if="listingHit(p)" class="badge vio" style="margin-left: 6px">命中</span>
                </td>
              </tr>
            </template>
            <tr v-else><td colspan="7"><div class="empty"><span class="big">◌</span>还没有上架数据</div></td></tr>
          </tbody>
        </table>
      </div>
      <div class="dim2 small" style="padding: 0 12px 10px">
        * 未取到 shelveUpTime，使用 createTime 计算上架时间；“命中”作为第二状态附加显示；商品信息单行省略，悬停查看完整内容。
      </div>
    </div>

    <!-- 事件流 -->
    <div class="card mt-2">
      <div class="card-head">
        <h3>事件流</h3>
        <span class="sub">仅上架监控</span>
        <div class="spacer"></div>
        <button class="btn ghost sm" title="连接服务器时会同时清空事件/日志缓冲；离线时只清空本地演示事件" @click="clearEvents">清空</button>
      </div>
      <div class="events" style="max-height: 320px">
        <template v-if="monitorEvents.length">
          <div v-for="(e, i) in monitorEvents" :key="i" class="ev" :class="e.kind">
            <span class="tm">{{ fmtTime(e.ts) }}</span>
            <span class="kd">{{ e.category }}</span>
            <span class="tx">{{ e.text }}</span>
          </div>
        </template>
        <div v-else class="empty"><span class="big">◌</span>暂无事件</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.grid.monitor-panels { grid-template-columns: minmax(0, 1fr); align-items: stretch; }
@media (min-width: 1200px) {
  .grid.monitor-panels { grid-template-columns: minmax(0, 1.25fr) minmax(450px, 1fr); }
}
.monitor-params { container-type: inline-size; }
.param-grid {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content minmax(0, 1fr);
  gap: 12px;
  align-items: center;
  font-size: 12px;
}
.param-grid label span, .with-unit span { color: var(--dim); white-space: nowrap; }
.with-unit { display: flex; gap: 6px; align-items: center; }
.with-unit input { min-width: 0; flex: 1; padding: 0; background: transparent; border: 0; outline: none; }
.with-unit:focus-within { border-color: var(--acc); box-shadow: 0 0 0 3px var(--chart-grid); }
.profit-hint { grid-column: span 2; }
.price-error { grid-column: 1 / -1; color: var(--bad); }
.product-info-cell { width: 360px; max-width: 360px; }
.product-info-text {
  display: block;
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@container (max-width: 680px) {
  .param-grid { gap: 10px 8px; }
  .param-grid label span { display: block; font-size: 11px; }
}
@container (max-width: 450px) {
  .param-grid { grid-template-columns: max-content minmax(0, 1fr); }
}
</style>
