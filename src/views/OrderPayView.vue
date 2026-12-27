<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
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
const HIT_STATUS = {
  paid: ['支付成功', 'ok'],
  pending: ['待支付', 'warn'],
  processing: ['处理中', 'warn'],
  failed: ['支付失败', 'bad'],
  no_order: ['未出单', 'bad'],
  cancelled: ['已取消', 'dim']
}
function hitBadge(s) {
  return HIT_STATUS[s] || [s || '处理中', 'dim']
}
function fmtSigned(v) {
  if (v === null || v === undefined || v === '') return '—'
  const n = Number(v)
  if (!Number.isFinite(n)) return '—'
  return (n >= 0 ? '+' : '') + fmtMoney(n)
}
const hitDetail = ref(null)
function openHitDetail(r) {
  hitDetail.value = r || null
}
function closeHitDetail() {
  hitDetail.value = null
}
function copyHitUrl() {
  const url = hitDetail.value && hitDetail.value.payUrl
  if (!url) return
  copyText(url).then(function (ok) {
    toast(ok ? '链接已复制' : '复制失败，请手动选择', ok ? 'ok' : 'warn')
  })
}
function onHitKeydown(e) {
  if (e.key === 'Escape' && hitDetail.value) closeHitDetail()
}
onMounted(async function () {
  window.addEventListener('keydown', onHitKeydown)
  if (api.online) await store.loadConfig()
})
onBeforeUnmount(function () {
  window.removeEventListener('keydown', onHitKeydown)
})
function exportOrders() {
  download('orders_' + Date.now() + '.json', JSON.stringify(store.orders, null, 2), 'application/json')
  toast('订单已导出', 'ok')
}
</script>

<template>
  <div>
    <PageHead title="下单支付" desc="赛马会话池 → 收银台与账号 → 命中记录 → 事件流 → 订单流水">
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

      <div class="side-stack">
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
                <textarea class="textarea" id="cashierUrl" rows="3" v-model="cashierUrl" placeholder="把一笔待付款的支付宝收银台链接粘这里"></textarea>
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
        <div class="card hit-card">
          <div class="card-head">
            <h3>命中记录</h3>
            <span class="sub">每次命中与支付结果</span>
            <div class="spacer"></div>
            <span class="sub">{{ store.hitRecords.length }} 条</span>
          </div>
          <div class="table-wrap hit-table-wrap">
            <table class="tbl hit-tbl">
              <thead>
                <tr><th>订单号</th><th>商品</th><th class="num">金额</th><th>账号</th><th>支付结果</th><th>时间</th></tr>
              </thead>
              <tbody>
                <template v-if="store.hitRecords.length">
                  <tr v-for="r in store.hitRecords" :key="r.key || (r.productId + '-' + r.hitAt)" class="hit-row" @click="openHitDetail(r)">
                    <td class="mono">{{ r.orderId || '—' }}</td>
                    <td class="hit-product" :title="r.title">
                      <span class="mono hit-no">{{ r.uniqueNo || r.productId }}</span>
                      <span class="hit-title">{{ r.title || '—' }}</span>
                    </td>
                    <td class="num">{{ fmtMoney(r.price) }}</td>
                    <td class="mono">{{ r.account || '—' }}</td>
                    <td><span class="badge" :class="hitBadge(r.status)[1]">{{ r.result || hitBadge(r.status)[0] }}</span></td>
                    <td class="mono dim">{{ fmtTime(r.hitAt) }}</td>
                  </tr>
                </template>
                <tr v-else><td colspan="6"><div class="empty"><span class="big">◌</span>还没有命中记录</div></td></tr>
              </tbody>
            </table>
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

    <div v-if="hitDetail" class="modal-mask" @click.self="closeHitDetail">
      <div class="modal hit-detail-modal" role="dialog" aria-modal="true">
        <div class="modal-head">
          <h3>命中详情 · {{ hitDetail.uniqueNo || hitDetail.productId }}</h3>
          <button class="btn ghost sm icon-btn" @click="closeHitDetail">✕</button>
        </div>
        <div class="modal-body">
          <div class="hit-detail-grid">
            <div class="hit-kv"><span>支付结果</span><b><span class="badge" :class="hitBadge(hitDetail.status)[1]">{{ hitDetail.result || hitBadge(hitDetail.status)[0] }}</span></b></div>
            <div class="hit-kv"><span>命中时间</span><b class="mono">{{ fmtTime(hitDetail.hitAt) }}</b></div>
            <div class="hit-kv"><span>螃蟹编号</span><b class="mono">{{ hitDetail.uniqueNo || '—' }}</b></div>
            <div class="hit-kv"><span>商品ID</span><b class="mono">{{ hitDetail.productId || '—' }}</b></div>
            <div class="hit-kv"><span>挂售价</span><b>{{ fmtMoney(hitDetail.price) }}</b></div>
            <div class="hit-kv"><span>估价</span><b>{{ hitDetail.estimate !== null ? fmtMoney(hitDetail.estimate) : '—' }}</b></div>
            <div class="hit-kv"><span>预估利润</span><b>{{ fmtSigned(hitDetail.profit) }}</b></div>
            <div class="hit-kv"><span>账号</span><b class="mono">{{ hitDetail.account || '—' }}</b></div>
            <div class="hit-kv"><span>订单号</span><b class="mono">{{ hitDetail.orderId || '—' }}</b></div>
            <div class="hit-kv"><span>平台状态</span><b>{{ hitDetail.tradeStatus || (hitDetail.verify && hitDetail.verify.status) || '—' }}</b></div>
            <div class="hit-kv"><span>实付金额</span><b>{{ hitDetail.paidAmount >= 0 ? fmtMoney(hitDetail.paidAmount) : '读不到' }}</b></div>
            <div class="hit-kv"><span>提交 / 席位</span><b>{{ hitDetail.attempts || 0 }} 次 / {{ hitDetail.seats || 0 }} 席</b></div>
          </div>
          <div class="hit-detail-block">
            <span>商品信息</span>
            <p class="hit-detail-text">{{ hitDetail.title || '—' }}</p>
          </div>
          <div v-if="hitDetail.failureReason" class="hit-detail-block">
            <span>失败原因</span>
            <p class="hit-detail-text hit-fail-text">{{ hitDetail.failureReason }}</p>
          </div>
          <div v-if="hitDetail.errCode || hitDetail.message" class="hit-detail-block">
            <span>错误码 / 说明</span>
            <p class="hit-detail-text"><span class="mono">{{ hitDetail.errCode || '—' }}</span> · {{ hitDetail.message || '—' }}</p>
          </div>
          <div v-if="hitDetail.pay && (hitDetail.pay.code !== undefined || hitDetail.pay.msg)" class="hit-detail-block">
            <span>支付返回</span>
            <p class="hit-detail-text">
              <span class="mono">code={{ hitDetail.pay.code !== undefined ? hitDetail.pay.code : '—' }} · {{ hitDetail.pay.state || '—' }}</span>
              <br>{{ hitDetail.pay.msg || '—' }}
            </p>
          </div>
          <div v-if="hitDetail.verify && (hitDetail.verify.reason || hitDetail.verify.status)" class="hit-detail-block">
            <span>平台核验</span>
            <p class="hit-detail-text">
              {{ hitDetail.verify.ok ? '通过' : '未通过' }} · 状态 {{ hitDetail.verify.status || '未知' }}
              · 实付 {{ Number(hitDetail.verify.paid_amount) >= 0 ? fmtMoney(hitDetail.verify.paid_amount) : '读不到' }}
              <span v-if="hitDetail.verify.reason"> · {{ hitDetail.verify.reason }}</span>
            </p>
          </div>
          <div v-if="hitDetail.payUrl" class="hit-detail-block">
            <span>收银台链接</span>
            <div class="hit-url-row">
              <input class="input mono" readonly :value="hitDetail.payUrl" />
              <button class="btn sm" @click="copyHitUrl">复制</button>
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="closeHitDetail">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.order-main-grid > .card,
.order-main-grid > .side-stack {
  min-width: 0;
  min-height: 0;
}
.order-main-grid > .card {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.race-card .card-body {
  flex: 1;
  display: flex;
  flex-direction: column;
}
.side-stack {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}
.side-stack > .card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.cashier-card {
  flex: 0 0 auto;
}
.cashier-card .card-body {
  display: flex;
  flex-direction: column;
  flex: 0 0 auto;
}
.cashier-card .field.mt-2 {
  flex: 0 0 auto;
}
.cashier-card .field.mt-2 label {
  flex: 0 0 auto;
}
.cashier-card .field.mt-2 textarea {
  min-height: 72px;
  resize: vertical;
}
.hit-card {
  flex: 1 1 0;
  overflow: hidden;
}
.hit-card .table-wrap {
  flex: 1 1 auto;
  min-height: 0;
  max-height: none;
  overflow: auto;
}
.hit-tbl {
  width: 100%;
  min-width: 520px;
}
.hit-row {
  cursor: pointer;
}
.hit-row:hover td {
  background: var(--panel-3);
}
.hit-product {
  max-width: 220px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hit-no {
  font-size: 11px;
}
.hit-title {
  margin-left: 6px;
  color: var(--dim);
  font-size: 11px;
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

.hit-detail-modal {
  width: min(720px, 100%);
}
.hit-detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 14px;
}
.hit-kv {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
}
.hit-kv > span,
.hit-detail-block > span {
  font-size: 11px;
  color: var(--dim-2);
}
.hit-detail-block {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.hit-detail-text {
  margin: 0;
  padding: 9px 10px;
  background: var(--panel-3);
  border: 1px solid var(--line);
  border-radius: 8px;
  line-height: 1.55;
  word-break: break-word;
}
.hit-fail-text {
  color: #d9534f;
}
.hit-url-row {
  display: flex;
  gap: 8px;
}
.hit-url-row .input {
  flex: 1;
  min-width: 0;
}
@media (max-width: 1100px) {
  .side-stack {
    height: auto;
  }
  .hit-card {
    flex: 0 0 auto;
    max-height: 320px;
  }
}
@media (max-width: 760px) {
  .hit-detail-grid {
    grid-template-columns: 1fr;
  }
}
</style>
