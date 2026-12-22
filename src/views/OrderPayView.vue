<script setup>
import { computed } from 'vue'
import { useAppStore } from '../stores/app.js'
import { fmtMoney, fmtTime, fmtNum, copyText, toast, confirmDialog, download } from '../lib/core.js'
import PageHead from '../components/PageHead.vue'
import StatCard from '../components/StatCard.vue'
import FormField from '../components/FormField.vue'
import SwitchRow from '../components/SwitchRow.vue'
import LogLines from '../components/LogLines.vue'

const store = useAppStore()
const cfg = store.config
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
  if (!al.cashierUrl) return '点「模拟下单取链接」获取'
  const sess = (String(al.cashierUrl).split('session=')[1] || '').slice(0, 14)
  return 'session ' + (sess || '—') + (al.cashierSavedAt ? ' · ' + agoText(al.cashierSavedAt) : '')
})

const raceState = computed(function () {
  return '状态：' + (store.warmRunning ? '预热中…' : (rt.slots || 0) + ' / ' + (cfg.race.pool_size || 3) + ' 就绪')
})

const raceDelays = computed({
  get: function () {
    const v = cfg.race.delays_ms
    return Array.isArray(v) ? v.join(',') : String(v || '')
  },
  set: function (v) {
    cfg.race.delays_ms = String(v || '')
      .split(/[,，]/)
      .map(function (x) { return Number(String(x).trim()) })
      .filter(function (x) { return !isNaN(x) })
  }
})

const cashierUrl = computed({
  get: function () {
    return al.cashierUrl || cfg.alipay.cashier_url || ''
  },
  set: function (v) {
    al.cashierUrl = v
  }
})

function copyCashier() {
  copyText(al.cashierUrl || '').then(function (ok) {
    toast(ok ? '链接已复制' : '复制失败，请手动选择', ok ? 'ok' : 'warn')
  })
}
function saveCashier() {
  cfg.alipay.cashier_url = al.cashierUrl || ''
  al.cashierSavedAt = Date.now()
  store.persist()
  toast('收银台链接已保存', 'ok')
}
function copyChain() {
  copyText(
    (store.chainLog || [])
      .map(function (l) { return fmtTime(l.ts) + ' ' + l.msg })
      .join('\n')
  )
  toast('链路日志已复制', 'ok')
}

async function warmPool() {
  store.warmRunning = true
  try {
    const r = await store.runAction('warm_pool')
    store.afterAction(r)
  } finally {
    store.warmRunning = false
  }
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
  const r = await store.runAction('manual_pay', { oid: o.orderId })
  o.status = 'paid'
  store.afterAction(r || { ok: true, msg: '支付成功' })
}
function exportOrders() {
  download('orders_' + Date.now() + '.json', JSON.stringify(store.orders, null, 2), 'application/json')
  toast('订单已导出', 'ok')
}
</script>

<template>
  <div>
    <PageHead title="下单支付" desc="赛马会话池 → 收银台与账号 → 链路日志 → 订单流水" />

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
      <StatCard label="收银台链接" :value="al.cashierUrl ? '已就绪' : '未获取'" :sub="linkSub" :cls="al.cashierUrl ? 'acc' : 'warn'" />
      <StatCard
        label="自动付款"
        :value="cfg.alipay.auto_pay ? '开启' : '关闭'"
        :sub="cfg.alipay.auto_pay ? '真扣钱，注意确认' : '仅手动付款'"
        :cls="cfg.alipay.auto_pay ? 'warn' : ''"
      />
    </div>

    <!-- 赛马预热（多账号并发抢单）—— 控件对齐原程序 GUI；顶部「就绪席位 / 预热状态」小卡 -->
    <div class="card mt-2">
      <div class="card-head">
        <h3>赛马会话池</h3>
        <span class="sub">赛马预热（多账号并发抢单）</span>
      </div>
      <div class="card-body">
        <div class="race-top">
          <StatCard label="就绪席位" :value="(rt.slots || 0) + ' / ' + (cfg.race.pool_size || 3)" sub="赛马池" cls="ok" />
          <StatCard
            label="预热状态"
            :value="store.warmRunning ? '预热中' : '空闲'"
            :sub="store.warmRunning ? '请稍候…' : '可点「预热会话池」'"
            :cls="store.warmRunning ? 'warn' : ''"
          />
          <div class="race-actions">
            <button class="btn primary" @click="warmPool">预热会话池</button>
            <div class="dim small" id="raceState">{{ raceState }}</div>
          </div>
        </div>
        <div class="divider"></div>
        <div class="form-grid">
          <FormField label="池大小" hint="1 ~ 20 个号">
            <input class="input mono" type="number" min="1" max="20" v-model.number="cfg.race.pool_size" />
          </FormField>
          <FormField label="预热超时" hint="5 ~ 180 秒">
            <input class="input mono" type="number" min="5" max="180" v-model.number="cfg.race.warm_timeout_sec" />
          </FormField>
          <FormField label="风控重试" hint="0 = 关 · 单位 ms">
            <input class="input mono" type="number" min="0" max="30000" step="100" v-model.number="cfg.order.retry_on_risk_ms" />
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
        <div class="hintline mt-2">默认参数（固定开启，不提供勾选框）：每号独立代理 · 包赔优先免费 · 首个成功即停</div>
      </div>
    </div>

    <!-- 收银台与账号 | 链路日志 —— 两张卡片同行并排，高度拉齐 -->
    <div class="grid cols-2 mt-2" style="align-items: stretch">
      <div class="card">
        <div class="card-head">
          <h3>收银台与账号</h3>
          <span class="sub">链接约 10 分钟有效</span>
          <div class="spacer"></div>
          <button class="btn ghost sm" @click="store.saveConfig()">💾 保存</button>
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
              title="从号池挑一个可用号真实下一单（不付款），拿到收银台后回填链接并刷新 CK + 指纹"
              @click="simOrder"
            >
              🎲 模拟下单取链接（号池选号 · 不付款）
            </button>
          </div>
        </div>
      </div>

      <div class="card" style="display: flex; flex-direction: column">
        <div class="card-head">
          <h3>链路日志</h3>
          <div class="spacer"></div>
          <button class="btn ghost sm" @click="copyChain">复制</button>
        </div>
        <div class="logs" id="chainLog" style="flex: 1; min-height: 0; max-height: none">
          <LogLines :rows="store.chainLog" />
        </div>
      </div>
    </div>

    <!-- 订单流水（所有卡片最后） -->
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
  </div>
</template>
