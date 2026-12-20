<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '../stores/app.js'
import { api, fmtMoney, fmtNum, fmtTime, toast } from '../lib/core.js'
import PageHead from '../components/PageHead.vue'
import StatCard from '../components/StatCard.vue'
import FormField from '../components/FormField.vue'
import SwitchRow from '../components/SwitchRow.vue'

const store = useAppStore()
const router = useRouter()
const rt = store.runtime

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

/* 时间窗口：界面单位分钟 ↔ 配置单位秒 */
const winMin = computed({
  get: function () {
    return Math.max(1, Math.round((Number(store.config.target.fresh_window_sec) || 300) / 60))
  },
  set: function (v) {
    store.config.target.fresh_window_sec = Number(v) * 60
  }
})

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
  return fm.value === 'http' || fm.value === 'interleave' ? 'interleave' : 'browser'
})
const mSess = computed(function () {
  const c = store.config
  return (c.poll[mk.value] && c.poll[mk.value].sessions) || (c.proxy.pool && c.proxy.pool.sessions) || 3
})
const mTtl = computed(function () {
  const c = store.config
  return (c.poll[mk.value] && c.poll[mk.value].ttl_sec) || (c.proxy.pool && c.proxy.pool.ttl_sec) || 0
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

/* 与桌面端 save_all 一致：监控参数是两种抓取方式的「共同值」，改一处同步两段 */
watch(
  function () {
    return [store.config.proxy.pool.sessions, store.config.proxy.pool.ttl_sec]
  },
  function (v) {
    store.config.poll.browser.sessions = v[0]
    store.config.poll.interleave.sessions = v[0]
    store.config.poll.browser.ttl_sec = v[1]
    store.config.poll.interleave.ttl_sec = v[1]
  }
)
watch(
  function () {
    return [store.config.poll.interval_ms, store.config.poll.page_size]
  },
  function (v) {
    store.config.poll.browser.interval_ms = v[0]
    store.config.poll.interleave.interval_ms = v[0]
    store.config.poll.browser.page_size = v[1]
    store.config.poll.interleave.page_size = v[1]
  }
)

const EVENT_LABEL = { hit: '命中', new: '上架', order: '锁单', pay: '支付', skip: '跳过', error: '错误' }
function evLabel(k) {
  return EVENT_LABEL[k] || k
}
function clearEvents() {
  store.events.length = 0
  store.persist()
}

/* 进入监控页时，如果已连上后端就把服务器 config.yaml 读进来 */
onMounted(async function () {
  if (api.online) await store.loadConfig()
})
async function reloadConfig() {
  const ok = await store.loadConfig()
  toast(ok ? '已从服务器读取配置' : '未连接服务器，保留本地配置', ok ? 'ok' : 'warn')
}
</script>

<template>
  <div>
    <PageHead title="监控" desc="目标筛选 / 轮询参数 / 最新上架 / 实时事件">
      <button class="btn primary" @click="store.startMonitor()">▶ 启动监控</button>
      <button class="btn" @click="store.pauseMonitor()">⏸ 暂停</button>
      <button class="btn" @click="store.resumeMonitor()">▶ 恢复</button>
      <button class="btn danger" @click="store.stopMonitor()">■ 停止</button>
    </PageHead>

    <div class="grid cols-2">
      <!-- 监控参数 —— 字段照搬桌面端 studio.py::_tab_monitor 的「监控参数」组 -->
      <div class="card">
        <div class="card-head">
          <h3>监控参数</h3>
          <div class="spacer"></div>
          <button class="btn ghost sm" title="从服务器 config.yaml 重新读取" @click="reloadConfig">↻ 读取服务器</button>
          <button class="btn ghost sm" @click="store.saveConfig()">💾 保存配置</button>
        </div>
        <div class="card-body">
          <div class="form-grid">
            <FormField label="gameId">
              <input class="input mono" type="number" min="1" max="999999" v-model.number="store.config.target.game_id" />
            </FormField>
            <FormField label="价格上限 ¥">
              <input class="input mono" type="number" min="0" max="10000000" v-model.number="store.config.target.price_max" />
            </FormField>
            <FormField label="时间窗口" hint="单位：分钟">
              <input class="input mono" type="number" min="1" max="1440" step="1" v-model.number="winMin" />
            </FormField>
            <FormField label="登录区">
              <select class="select" v-model="loginFilter">
                <option v-for="o in LOGIN_FILTERS" :key="o" :value="o">{{ o }}</option>
              </select>
            </FormField>
            <FormField label="轮询间隔" hint="单位：ms">
              <input class="input mono" type="number" min="200" max="60000" v-model.number="store.config.poll.interval_ms" />
            </FormField>
            <FormField label="每页条数">
              <input class="input mono" type="number" min="1" max="30" v-model.number="store.config.poll.page_size" />
            </FormField>
            <FormField label="L3 每几轮翻一次" hint="单位：轮（仅不限量套餐生效：1=每轮都翻；10=每 10 轮翻一次，省采样抓新货）">
              <input class="input mono" type="number" min="1" max="100" v-model.number="store.config.poll.unlimited.l3_every_n_rounds" />
            </FormField>
            <FormField label="只显示上架" hint="单位：分钟（0 = 不限，调试用：只把最近 N 分钟内的号显示在下面）">
              <input class="input mono" type="number" min="0" max="240" v-model.number="store.config.poll.list_window_minutes" />
            </FormField>
          </div>
          <div class="divider"></div>
          <SwitchRow v-model="store.config.order.auto_from_hit" title="命中即自动下单（利润 > 0）" desc="利润为正就抢；赛马池必须已预热" />
          <div class="hintline">注：保存时 轮询间隔 / 每页条数 / 会话数 / IP 有效期 会同步写入 browser 与 interleave 两段。</div>
        </div>
      </div>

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
              <input class="input mono" type="number" min="1" max="10" v-model.number="store.config.proxy.pool.sessions" />
            </FormField>
            <FormField label="IP 有效期" :hint="'0 = 自动解析 · ' + ttlHint">
              <input class="input mono" type="number" min="0" max="7200" step="60" v-model.number="store.config.proxy.pool.ttl_sec" />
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
          <thead><tr><th>时间</th><th>编号</th><th>名称</th><th class="num">挂售价</th><th class="num">估价</th><th>状态</th></tr></thead>
          <tbody>
            <template v-if="store.products.length">
              <tr v-for="p in store.products" :key="p.id">
                <td class="mono dim">{{ fmtTime(p.time) }}</td>
                <td class="mono">{{ p.no }}</td>
                <td class="grow">{{ p.name }}</td>
                <td class="num">{{ fmtMoney(p.price) }}</td>
                <td class="num">{{ fmtMoney(p.estimate) }}</td>
                <td>
                  <span class="badge" :class="p.status === 'hit' ? 'vio' : p.status === 'skip' ? 'dim' : 'acc'">
                    {{ p.status === 'hit' ? '命中' : p.status === 'skip' ? '跳过' : '新上架' }}
                  </span>
                </td>
              </tr>
            </template>
            <tr v-else><td colspan="6"><div class="empty"><span class="big">◌</span>还没有上架数据</div></td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- 事件流 -->
    <div class="card mt-2">
      <div class="card-head">
        <h3>事件流</h3>
        <div class="spacer"></div>
        <button class="btn ghost sm" @click="clearEvents">清空</button>
      </div>
      <div class="events" style="max-height: 320px">
        <template v-if="store.events.length">
          <div v-for="(e, i) in store.events" :key="i" class="ev" :class="e.kind">
            <span class="tm">{{ fmtTime(e.ts) }}</span>
            <span class="kd">{{ evLabel(e.kind) }}</span>
            <span class="tx">{{ e.text }}</span>
          </div>
        </template>
        <div v-else class="empty"><span class="big">◌</span>暂无事件</div>
      </div>
    </div>
  </div>
</template>
