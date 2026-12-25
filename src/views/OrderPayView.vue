<script setup>
import { computed, onMounted, ref } from 'vue'
import { useAppStore } from '../stores/app.js'
import { api, fmtMoney, fmtTime, copyText, toast, confirmDialog, download } from '../lib/core.js'
import { classifyEvent } from '../lib/eventClass.js'
import PageHead from '../components/PageHead.vue'
import StatCard from '../components/StatCard.vue'
import FormField from '../components/FormField.vue'
import SwitchRow from '../components/SwitchRow.vue'
import LogLines from '../components/LogLines.vue'

const store = useAppStore()
const cfg = computed(function () { return store.config })
const al = store.alipay
const rt = store.runtime

function agoText(ts) {
  if (!ts) return ''
  const m = Math.round((Date.now() - ts) / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return m + ' 分钟前'
  return Math.round(m / 60) + ' 小时前'
}

const linkSub = computed(function () {
  if (!cashierUrl.value) return '点「模拟下单取链接」获取'
  const sess = (String(cashierUrl.value).split('session=')[1] || '').slice(0, 14)
  return 'session ' + (sess || '—') + (al.cashierSavedAt ? ' · ' + agoText(al.cashierSavedAt) : '')
})

const raceLanes = computed(function () {
  return Array.isArray(rt.raceLanes) ? rt.raceLanes : []
})
const raceReadyCount = computed(function () {
  if (raceLanes.value.length) {
    return raceLanes.value.filter(function (l) { return l && l.ready }).length
  }
  return Number(rt.slots) || 0
})
const raceTotal = computed(function () {
  return Math.max(0, Math.min(20, Number(cfg.value.race.pool_size) || 0))
})
const proxyRows = computed(function () {
  return Array.from({ length: raceTotal.value }, function (_, i) {
    return 'L' + (i + 1)
  })
})
function laneProxyText(l) {
  if (!l) return '—'
  if (!l.proxy) return '直连'
  return l.proxy_port ? l.proxy + ':' + l.proxy_port : l.proxy
}
function laneStateText(l) {
  if (!l) return '预热中'
  if (l.leased) return '使用中'
  return l.ready ? '就绪' : '预热中'
}

const raceDelays = computed({
  get: function () {
    const v = cfg.value.race.delays_ms
    return Array.isArray(v) ? v.join(',') : String(v || '')
  },
  set: function (v) {
    cfg.value.race.delays_ms = String(v || '')
      .split(/[,，]/)
      .map(function (x) { return Number(String(x).trim()) })
      .filter(function (x) { return !isNaN(x) })
  }
})

const orderEvents = computed(function () {
  const out = []
  const rows = Array.isArray(store.events) ? store.events : []
  rows.forEach(function (e) {
    const c = classifyEvent(e)
    if (c.scope === 'order') out.push(Object.assign({}, e, c))
  })
  return out
})
const orderRows = computed(function () {
  return orderEvents.value.map(function (e) {
    return {
      ts: e.ts,
      level: e.level,
      msg: e.text,
      kind: e.kind,
      category: e.category,
      key: e.key,
      scope: e.scope
    }
  })
})

const cashierUrl = computed({
  get: function () {
    if (api.online) return cfg.value.alipay.cashier_url || ''
    return al.cashierUrl || cfg.value.alipay.cashier_url || ''
  },
  set: function (v) {
    cfg.value.alipay.cashier_url = v || ''
    al.cashierUrl = v || ''
  }
})
const orderProxyApi = computed({
  get: function () {
    const p = cfg.value.order_proxy
    return (p && p.api) || ''
  },
  set: function (v) {
    if (!cfg.value.order_proxy || typeof cfg.value.order_proxy !== 'object' || Array.isArray(cfg.value.order_proxy)) {
      cfg.value.order_proxy = { enabled: true, verify: true, ttl_sec: 600, test_url: 'https://myip.ipip.net' }
    }
    cfg.value.order_proxy.api = v || ''
  }
})
const orderProxyEnabled = computed({
  get: function () {
    return !!(cfg.value.order_proxy && cfg.value.order_proxy.enabled)
  },
  set: function (v) {
    if (!cfg.value.order_proxy || typeof cfg.value.order_proxy !== 'object' || Array.isArray(cfg.value.order_proxy)) {
      cfg.value.order_proxy = { enabled: true, verify: true, ttl_sec: 600, test_url: 'https://myip.ipip.net' }
    }
    cfg.value.order_proxy.enabled = !!v
  }
})

function copyCashier() {
  copyText(cashierUrl.value || '').then(function (ok) {
    toast(ok ? '链接已复制' : '复制失败，请手动选择', ok ? 'ok' : 'warn')
  })
}
const saving = ref(false)
async function saveOrderConfig() {
  if (saving.value) return
  saving.value = true
  try {
    await store.saveConfig()
  } finally {
    saving.value = false
  }
}
async function warmRacePool() {
  if (store.warmRunning) return
  const race = cfg.value.race ? JSON.parse(JSON.stringify(cfg.value.race)) : {}
  const op = cfg.value.order_proxy || {}
  const r = await store.runAction('warm_pool', {
    race: race,
    order_proxy: { enabled: op.enabled !== false, api: op.api || '' }
  })
  store.afterAction(r)
  await store.tick()
}

async function saveCashier() {
  if (saving.value) return
  cashierUrl.value = cashierUrl.value || ''
  saving.value = true
  try {
    const r = await store.saveConfig()
    if (r && r.ok !== false) {
      al.cashierSavedAt = Date.now()
      store.persist()
    }
  } finally {
    saving.value = false
  }
}
function copyChain() {
  copyText(
    orderEvents.value
      .map(function (e) { return fmtTime(e.ts) + ' [' + e.category + '] ' + e.text })
      .join('\n')
  )
  toast('事件流已复制', 'ok')
}

async function simOrder() {
  const ok = await confirmDialog(
    '模拟下单',
    '将用号池里一个可用账号真实下一单（不付款），约 10 分钟后平台自动取消。继续？'
  )
  if (!ok) return
  await store.simOrder()
}

async function protocolPay() {
  const ok = await confirmDialog('确认协议付款', '这会真实扣钱，确定继续吗？', true)
  if (!ok) return
  await store.exec('protocol_pay')
}

const ORDER_STATUS = {
  paid: ['已支付', 'ok'],
  pending: ['待支付', 'warn'],
  failed: ['失败', 'bad'],
  cancelled: ['已取消', 'dim']
}
function orderBadge(s) {
  return ORDER_STATUS[s] || [s, 'dim']
}
async function payOrder(o) {
  const ok = await confirmDialog('确认支付', '将支付订单 ' + o.orderId + '，真实扣款。继续？', true)
  if (!ok) return
  const r = await store.runAction('manual_pay', { oid: o.orderId, payUrl: o.payUrl || '' })
  if (r && r.ok) o.status = 'paid'
  store.afterAction(r || { ok: false, msg: '支付失败：后端未响应' })
  if (r && r.ok) await store.tick()
}
onMounted(async function () {
  if (api.online) await store.loadConfig()
})
function exportOrders() {
  download('orders_' + Date.now() + '.json', JSON.stringify(store.orders, null, 2), 'application/json')
  toast('订单已导出', 'ok')
}
</script>

<template>
  <div>
    <PageHead title="下单支付" desc="赛马会话池 → 收银台与账号 → 事件流 → 订单流水">
      <button class="btn ghost" :disabled="saving" @click="saveOrderConfig">{{ saving ? '保存中…' : '💾 保存配置' }}</button>
    </PageHead>

    <!-- 顶部状态：四张卡一行自适应 -->
    <div class="grid metrics">
      <StatCard
        label="CK 条数"
        :value="al.ckCount ? al.ckCount + ' 条' : '未初始化'"
        :sub="al.ckCount ? '最近更新 ' + (al.ckAgeMin || 0) + ' 分钟前' : '先点「初始化登录」'"
        :cls="al.ckCount ? 'ok' : 'warn'"
      />
      <StatCard
        label="设备指纹"
        :value="al.envBytes ? al.envBytes + ' B' : '未抓取'"
        :sub="al.envBytes ? (al.envAgeMin || 0) + ' 分钟前' : '需要真收银台页'"
        :cls="al.envBytes ? 'ok' : 'warn'"
      />
      <StatCard label="收银台链接" :value="cashierUrl ? '已就绪' : '未获取'" :sub="linkSub" :cls="cashierUrl ? 'acc' : 'warn'" />
      <StatCard
        label="自动付款"
        :value="cfg.alipay.auto_pay ? '开启' : '关闭'"
        :sub="cfg.alipay.auto_pay ? '真扣钱，注意确认' : '仅手动付款'"
        :cls="cfg.alipay.auto_pay ? 'warn' : ''"
      />
    </div>

    <!-- 赛马区 + 收银台与账号 并列 -->
    <div class="grid cols-2 mt-2 order-main-grid" style="align-items: stretch">
      <div class="card race-card">
        <div class="card-head">
        <h3>赛马会话池</h3>
        <span class="sub">赛马预热（多账号并发抢单）</span>
        <div class="spacer"></div>
        <button class="btn sm" :disabled="store.warmRunning" @click="warmRacePool">
          {{ store.warmRunning ? '预热中…' : '预热赛马池' }}
        </button>
      </div>
      <div class="card-body">
        <div class="lanes-top">
          <StatCard
            label="就绪代理"
            :value="raceReadyCount + ' / ' + raceTotal"
            sub="下单代理"
            :cls="raceTotal && raceReadyCount === raceTotal ? 'ok' : 'warn'"
          />
          <div class="lanes-list">
            <template v-if="raceLanes.length">
              <div v-for="(l, i) in raceLanes" :key="(l && l.name) || 'lane-' + i" class="lane">
                <span class="lane-name mono">{{ (l && l.name) || 'L' + (i + 1) }}</span>
                <span class="lane-ip mono">{{ laneProxyText(l) }}</span>
                <span v-if="l && l.warm_ms" class="lane-ms mono">{{ Math.round(l.warm_ms) }}ms</span>
                <span class="badge" :class="l && l.ready ? 'ok' : 'warn'">{{ laneStateText(l) }}</span>
              </div>
            </template>
            <template v-else>
              <div v-for="name in proxyRows" :key="name" class="lane">
                <span class="lane-name mono">{{ name }}</span>
              </div>
            </template>
          </div>
        </div>
        <div class="divider"></div>
        <div class="form-grid">
          <FormField label="提取接口" hint="下单代理 order_proxy.api" :span="true">
            <input class="input mono" v-model="orderProxyApi" placeholder="代理提取 API 链接" />
          </FormField>
          <SwitchRow v-model="orderProxyEnabled" title="启用下单代理"
            desc="与桌面端一致：赛马预热和下单席位使用 order_proxy 代理" />
          <FormField label="池大小" hint="1 ~ 20 个号">
            <input class="input mono" type="number" min="1" max="20" v-model.number="cfg.race.pool_size" />
          </FormField>
          <FormField label="预热超时" hint="5 ~ 180 秒">
            <input class="input mono" type="number" min="5" max="180" v-model.number="cfg.race.warm_timeout_sec" />
          </FormField>
          <FormField label="号池">
            <select class="select" v-model="cfg.race.pool">
              <option v-for="p in ['全部 A~E', 'A', 'B', 'C', 'D', 'E']" :key="p" :value="p">{{ p }}</option>
            </select>
          </FormField>
          <FormField label="起跑延迟" :span="true">
            <input class="input mono" v-model="raceDelays" placeholder="起跑延迟，逗号分隔毫秒，如 0,80,160" />
          </FormField>
        </div>
        <div class="divider"></div>
        <SwitchRow v-model="cfg.race.enabled" title="启用赛马" />
        <SwitchRow v-model="store.config.order.auto_from_hit" title="命中即自动下单"
          desc="下单利润金额在「监控」页设置，赛马池需提前预热" />
        <SwitchRow v-model="cfg.order.retry_on_risk" title="风控重试"
          desc="仅 tra10067 触发；开启后按风控延时和尝试次数自动重试" />
        <div class="risk-retry-block">          
          <div class="form-grid risk-retry-grid">
            <FormField label="风控延时" hint="单位 ms · 0 = 不重试">
              <input class="input mono" type="number" min="0" max="30000" step="100" :disabled="!cfg.order.retry_on_risk" v-model.number="cfg.order.retry_on_risk_ms" />
            </FormField>
            <FormField label="尝试次数" hint="首次提交后额外重试次数 1~10">
              <input class="input mono" type="number" min="1" max="10" step="1" :disabled="!cfg.order.retry_on_risk" v-model.number="cfg.order.retry_on_risk_attempts" />
            </FormField>
          </div>
        </div>
        <div class="hintline mt-2">默认参数（固定开启，不提供勾选框）：每号独立代理 · 包赔优先免费 · 首个成功即停</div>
      </div>
      </div>

      <div class="card cashier-card">
        <div class="card-head">
          <h3>收银台与账号</h3>
          <span class="sub">链接约 10 分钟有效</span>
          <div class="spacer"></div>
          <button class="btn ghost sm" :disabled="saving" @click="saveOrderConfig">{{ saving ? '保存中…' : '💾 保存' }}</button>
        </div>
        <div class="card-body">
          <div class="form-grid">
            <FormField label="支付宝账号">
              <input class="input mono" v-model="cfg.alipay.account" placeholder="支付宝账号" />
            </FormField>
            <FormField label="支付密码">
              <input class="input" type="password" v-model="cfg.alipay.pin" placeholder="留空则用 ALIPAY_PIN 环境变量" />
            </FormField>
          </div>
          <div class="field mt-2">
            <label>收银台链接（点「模拟下单取链接」会自动回填）</label>
            <textarea class="textarea" id="cashierUrl" rows="4" v-model="cashierUrl" placeholder="把一笔待付款的支付宝收银台链接粘这里"></textarea>
          </div>
          <div class="row mt-2">
            <button class="btn sm" @click="copyCashier">复制链接</button>
            <button class="btn sm" @click="saveCashier">保存链接</button>
            <button
              class="btn primary sm"
              title="从号池挑一个可用号真实下一单（不付款），拿到收银台后回填链接"
              @click="simOrder"
            >
              🎲 模拟下单取链接（号池选号 · 不付款）
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-head">
        <h3>订单流水</h3>
        <div class="spacer"></div>
        <span class="sub">{{ store.orders.length }} 条</span>
        <button class="btn ghost sm" @click="exportOrders">导出</button>
      </div>
      <div class="table-wrap">
        <table class="tbl">
          <thead>
            <tr><th>订单号</th><th>商品</th><th class="num">金额</th><th>账号</th><th>状态</th><th>时间</th><th></th></tr>
          </thead>
          <tbody>
            <template v-if="store.orders.length">
              <tr v-for="o in store.orders" :key="o.orderId">
                <td class="mono">{{ o.orderId }}</td>
                <td class="mono">{{ o.product }}</td>
                <td class="num">{{ fmtMoney(o.amount) }}</td>
                <td class="mono">{{ o.account }}</td>
                <td><span class="badge" :class="orderBadge(o.status)[1]">{{ orderBadge(o.status)[0] }}</span></td>
                <td class="mono dim">{{ fmtTime(o.time) }}</td>
                <td>
                  <button v-if="o.status === 'pending'" class="btn primary xs" @click="payOrder(o)">支付</button>
                </td>
              </tr>
            </template>
            <tr v-else><td colspan="7"><div class="empty"><span class="big">◌</span>还没有订单</div></td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="card mt-2">
      <div class="card-head">
        <h3>事件流</h3>
        <div class="spacer"></div>
        <button class="btn ghost sm" @click="copyChain">复制</button>
      </div>
      <div class="logs order-event-log" id="chainLog">
        <LogLines :rows="orderRows" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.order-main-grid > .card {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.order-main-grid > .card > .card-body {
  flex: 1;
}
.race-card .card-body,
.cashier-card .card-body {
  display: flex;
  flex-direction: column;
}
.cashier-card .field.mt-2 {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.cashier-card .field.mt-2 label {
  flex: 0 0 auto;
}
.cashier-card .field.mt-2 textarea {
  flex: 1 1 auto;
  min-height: 96px;
  resize: vertical;
}
.risk-retry-block {
  margin-top: 6px;
  padding-left: 12px;
  border-left: 2px solid var(--line);
}
.risk-retry-grid {
  margin-top: 8px;
}
.order-event-log {
  min-height: 160px;
  max-height: 360px;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
}
</style>
