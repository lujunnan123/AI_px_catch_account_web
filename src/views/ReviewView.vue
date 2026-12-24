<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useReviewStore } from '../stores/review.js'
import { download, fmtDateTime, fmtTime, toast } from '../lib/core.js'
import { dateRange, dayKey, periods, reviewCsv, statuses, summarize } from '../lib/review.js'
import ReviewStats from '../components/ReviewStats.vue'

const store = useReviewStore()
const game = ref('全部')
const platform = ref('全部')
const type = ref('全部类型')
const status = ref('')
const search = ref('')
const operator = ref('')
const start = ref('')
const end = ref('')
const period = ref('全部')
const hint = ref(true)
const limit = ref(100)
const table = ref(null)
const modal = ref(null)
const draft = ref(null)
const actions = [
  { label: '成交', status: '已成交', cls: 'ok' },
  { label: '交易中', status: '交易中', cls: '' },
  { label: '未成交', status: '未成交', cls: 'danger' }
]
const operators = computed(function () {
  if (store.backend && store.loaded) return (store.operators || []).slice()
  const out = (store.operators || []).slice()
  store.records.forEach(function (row) {
    if (row.operator && out.indexOf(row.operator) < 0) out.push(row.operator)
  })
  return out
})
const games = computed(function () {
  const names = [...new Set(store.records.map(row => row.game).filter(Boolean))]
  return ['全部', ...(names.length ? names : ['三角洲行动'])]
})
const byGame = computed(() => store.records.filter(row => game.value === '全部' || row.game === game.value))
const badRange = computed(() => start.value && end.value && start.value > end.value)

let syncTimer = null
onMounted(async function () {
  await store.sync()
  syncTimer = setInterval(function () { store.sync() }, 3000)
})
onUnmounted(function () {
  if (syncTimer) clearInterval(syncTimer)
})

function setPeriod(p) {
  const [a, b] = dateRange(p, new Date())
  period.value = p
  start.value = a
  end.value = b
}

// 状态切换只缩小表格范围，保留同一口径下各状态的数量和成交率。
const matching = computed(() => {
  const text = search.value.trim().toLowerCase()
  const name = operator.value.trim().toLowerCase()
  return byGame.value.filter(row => {
    if (platform.value !== '全部' && row.platform !== platform.value) return false
    if (type.value !== '全部类型' && row.type !== type.value) return false
    const day = dayKey(row.time)
    if ((start.value && day < start.value) || (end.value && day > end.value)) return false
    if (name && !row.operator.toLowerCase().includes(name)) return false
    return !text || [row.account, row.product, row.qq, row.note, row.order_id].some(v => String(v || '').toLowerCase().includes(text))
  })
})
const summary = computed(() => summarize(matching.value))
const results = computed(() => status.value ? matching.value.filter(row => row.status === status.value) : matching.value)
const visible = computed(() => results.value.slice(0, limit.value))
watch([game, platform, type, status, search, operator, start, end], () => {
  limit.value = 100
  table.value.scrollTop = 0
})

function resetFilters() {
  game.value = '全部'
  platform.value = '全部'
  type.value = '全部类型'
  status.value = search.value = operator.value = ''
  setPeriod('全部')
}

async function edit(row, nextStatus) {
  draft.value = { ...row, status: nextStatus }
  await nextTick()
  modal.value.showModal()
}

async function save() {
  if (!draft.value.operator.trim()) return toast('请填写操作人', 'warn')
  const r = await store.record(draft.value.id || draft.value.product, draft.value)
  if (r && r.ok === false) return toast(r.msg || '核单更新失败', 'bad', 3200)
  modal.value.close()
  toast(draft.value.product + ' 已更新为「' + draft.value.status + '」', 'ok')
}

async function addOperator(target) {
  const raw = window.prompt('新增操作人姓名（最多 20 字）', '')
  if (raw == null) return
  const name = raw.trim()
  if (!name) return toast('请输入操作人姓名', 'warn')
  const r = await store.addOperator(name)
  if (r && r.ok === false) return toast(r.msg || '新增操作人失败', 'bad', 3000)
  if (target === 'draft' && draft.value) draft.value.operator = name
  if (target === 'filter') operator.value = name
  toast((r && r.msg) || '已新增操作人', 'ok', 2500)
}

async function removeOperator(name) {
  const n = String(name || '').trim()
  if (!n) return toast('先选择要删除的操作人', 'warn')
  if (!window.confirm('确定删除操作人「' + n + '」？')) return
  const r = await store.deleteOperator(n)
  if (r && r.ok === false) return toast(r.msg || '删除操作人失败', 'bad', 3000)
  if (operator.value === n) operator.value = ''
  if (draft.value && draft.value.operator === n) draft.value.operator = ''
  toast((r && r.msg) || '已删除操作人', 'ok', 2500)
}

function exportCsv() {
  download('抢号核单-' + dayKey(Date.now()) + '.csv', reviewCsv(results.value), 'text/csv;charset=utf-8')
}
</script>

<template>
  <div class="review">
    <section class="card filters">
      <div class="card-head">
        <h3>抢号核单</h3>
        <div class="seg" role="group" aria-label="游戏分类">
          <button v-for="g in games" :key="g" :class="{ active: game === g }"
            :aria-pressed="game === g" @click="game = g">{{ g }} <b>{{ g === '全部' ? store.records.length : store.records.filter(row => row.game === g).length }}</b></button>
        </div>
        <div class="spacer"></div>
        <div class="row gap-1 tools">
          <input v-model="search" class="input search" type="search" aria-label="搜索核单" placeholder="搜账号 / QQ / 商品编号 / 说明" />
          <div class="row gap-1 operator-box">
            <select v-model="operator" class="input operator" aria-label="筛选操作人">
              <option value="">全部操作人</option>
              <option v-for="name in operators" :key="name" :value="name">{{ name }}</option>
            </select>
            <button type="button" class="btn sm" title="新增操作人" @click="addOperator('filter')">＋</button>
            <button type="button" class="btn sm" title="删除当前操作人" :disabled="!operator" @click="removeOperator(operator)">－</button>
          </div>
          <datalist id="review-operators"><option v-for="name in operators" :key="name" :value="name"></option></datalist>
          <div class="row gap-1 dates">
            <input v-model="start" class="input" type="date" :max="end" aria-label="开始日期" @input="period = ''" />
            <span class="dim">至</span>
            <input v-model="end" class="input" type="date" :min="start" aria-label="结束日期" @input="period = ''" />
          </div>
          <button class="btn" :disabled="!results.length" title="导出所有符合筛选条件的记录" @click="exportCsv">导出 CSV</button>
        </div>
      </div>
      <div class="row gap-1 platforms" role="group" aria-label="交易平台">
        <button v-for="p in ['全部', '螃蟹', '盼之']" :key="p" class="btn chip" :class="{ selected: platform === p }"
          :aria-pressed="platform === p" @click="platform = p">
          {{ p }} <b>{{ p === '全部' ? byGame.length : byGame.filter(row => row.platform === p).length }}</b>
        </button>
        <div class="spacer"></div>
        <span v-if="badRange" class="error" role="alert">开始日期不能晚于结束日期</span>
        <span class="dim small">{{ store.backend ? '后端同步' : '本地演示数据' }}</span>
      </div>
    </section>

    <div v-if="hint" class="row tip">
      <span class="flex1">提示：点击行尾的「成交 / 交易中 / 未成交」，可选择操作人、填写 QQ 和备注。</span>
      <button class="btn ghost sm icon-btn" aria-label="关闭提示" @click="hint = false">✕</button>
    </div>

    <div class="grid layout">
      <div class="list">
        <section class="card overview">
          <div class="card-head">
            <h3>实时概览</h3><span class="sub">{{ platform }}</span>
            <div class="spacer"></div>
            <div class="seg" role="group" aria-label="快捷日期">
              <button v-for="p in periods" :key="p" :class="{ active: period === p }"
                :aria-pressed="period === p" @click="setPeriod(p)">{{ p }}</button>
            </div>
          </div>
          <div class="card-body">
            <div class="row totals">
              <span>当前抢到 <b>{{ summary.total }}</b></span>
              <span v-for="s in statuses" :key="s">{{ s }} <b>{{ summary.counts[s] }}</b></span>
              <span title="已成交 ÷（已成交 + 未成交）">成交率 <b class="rate">{{ summary.rate }}</b></span>
            </div>
            <div class="row gap-1" role="group" aria-label="交易状态">
              <button v-for="s in statuses" :key="s" class="btn chip" :class="{ selected: status === s }"
                :aria-pressed="status === s" @click="status = status === s ? '' : s">
                {{ s }} <b>{{ summary.counts[s] }}</b>
              </button>
              <button v-if="status" class="btn ghost sm" @click="status = ''">全部状态</button>
            </div>
            <div class="row gap-1 mt-1" role="group" aria-label="账号类型">
              <button v-for="t in ['全部类型', '个人号', '商家号']" :key="t" class="btn chip"
                :class="{ selected: type === t }" :aria-pressed="type === t" @click="type = t">{{ t }}</button>
            </div>
          </div>
        </section>

        <div class="row counter">
          <span aria-live="polite">共 {{ results.length }} 条，已显示 {{ visible.length }} 条</span>
          <div class="spacer"></div>
          <button class="btn ghost sm" @click="resetFilters">重置筛选</button>
          <button v-if="limit < results.length" class="btn sm" @click="limit += 100">加载更多</button>
        </div>
        <div ref="table" class="card table-wrap">
          <table class="tbl" aria-label="抢号核单列表">
            <thead><tr>
              <th>序号</th><th>游戏</th><th>账号</th><th class="type-col">类型</th><th class="product-col">商品编号</th><th>价格</th>
              <th>状态/结果</th><th>说明<span class="compact"> / QQ</span></th><th class="qq-col">QQ</th>
              <th>操作</th><th>时间</th><th class="operator-col">操作人</th>
            </tr></thead>
            <tbody>
              <tr v-for="(row, i) in visible" :key="row.id || row.product" :class="{ pending: row.status === '待处理' }">
                <td class="dim">{{ i + 1 }}</td>
                <td>{{ row.platform }}·{{ row.game }}<small>[{{ row.product }}]<span class="compact"> · {{ row.type }}</span></small></td>
                <td class="account">
                  <strong>{{ row.account }}</strong>
                  <small>{{ row.demoPassword }}</small>
                </td>
                <td class="type-col"><span class="badge" :class="row.type === '个人号' ? 'acc' : 'vio'">{{ row.type }}</span></td>
                <td class="mono product-col">{{ row.product }}</td>
                <td class="price">¥{{ row.price }}</td>
                <td>
                  <div class="result" :class="{ error: row.status === '待处理', won: row.status === '已成交', trading: row.status === '交易中' }">
                    <b>{{ row.status }}</b><small>{{ fmtDateTime(row.updated) }}</small>
                  </div>
                </td>
                <td><div class="truncate note" :title="row.note">{{ row.note || '—' }}</div><small v-if="row.qq" class="compact">{{ row.qq }}</small></td>
                <td class="qq-col">{{ row.qq || '—' }}</td>
                <td>
                  <div v-if="row.status === '待处理'" class="row nowrap gap-1">
                    <button v-for="action in actions" :key="action.status" class="btn sm" :class="action.cls"
                      @click="edit(row, action.status)">{{ action.label }}</button>
                  </div>
                </td>
                <td>{{ fmtTime(row.time) }}<small>{{ dayKey(row.time) }}</small><small v-if="row.operator" class="compact truncate name" :title="row.operator">{{ row.operator }}</small></td>
                <td class="operator-col"><div class="truncate name" :title="row.operator">{{ row.operator || '—' }}</div></td>
              </tr>
            </tbody>
          </table>
          <div v-if="!results.length" class="empty">没有匹配的核单记录，请调整筛选条件。</div>
        </div>
      </div>
      <ReviewStats :rows="matching" :summary="summary" :end="end || dayKey(Date.now())" />
    </div>

    <dialog ref="modal" aria-labelledby="review-title" @click.self="modal.close()">
      <form v-if="draft" class="modal" @submit.prevent="save">
        <div class="modal-head">
          <h3 id="review-title">核单 · {{ draft.product }} · {{ draft.status }}</h3>
          <button type="button" class="btn ghost sm icon-btn" aria-label="关闭" @click="modal.close()">✕</button>
        </div>
        <div class="modal-body">
          <div class="dim">{{ draft.platform }} · {{ draft.game }}　{{ draft.account }}　¥{{ draft.price }}</div>
          <div class="field">
            <label for="review-operator">操作人（必填）</label>
            <div class="row gap-1 operator-row">
              <input id="review-operator" v-model.trim="draft.operator" class="input" list="review-operators"
                placeholder="选择或输入操作人" maxlength="20" required autofocus />
              <button type="button" class="btn sm" title="新增操作人" @click="addOperator('draft')">＋</button>
              <button type="button" class="btn sm" title="删除当前操作人" :disabled="!draft.operator"
                @click="removeOperator(draft.operator)">－</button>
            </div>
          </div>
          <div class="field">
            <label for="review-qq">QQ</label>
            <input id="review-qq" v-model.trim="draft.qq" class="input" inputmode="numeric"
              placeholder="选填" maxlength="12" pattern="[0-9]{5,12}" title="请填写 5 至 12 位数字" />
          </div>
          <div class="field">
            <label for="review-note">备注</label>
            <textarea id="review-note" v-model.trim="draft.note" class="textarea" placeholder="选填，最多 200 字" maxlength="200"></textarea>
          </div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn" @click="modal.close()">取消</button>
          <button class="btn primary">确认{{ draft.status === '已成交' ? '成交' : draft.status }}</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.review { container-type: inline-size; font-variant-numeric: tabular-nums; }
.filters, .tip { margin-bottom: 12px; }
.filters .card-head { padding: 10px 16px; }
.seg { flex-wrap: wrap; }
.seg button { white-space: nowrap; }
.seg b { margin-left: 4px; }
.tools .input { width: auto; height: 30px; font-size: 12px; }
.tools .search { width: 218px; }
.tools .operator { width: 108px; }
.operator-box { flex-wrap: nowrap; }
.operator-row { flex-wrap: nowrap; }
.operator-row .input { flex: 1; min-width: 0; }
.dates .input { padding: 0 7px; }
.platforms { padding: 8px 16px; }
.chip { border-radius: 99px; height: 28px; }
.chip b { color: var(--acc); }
.chip.selected { background: var(--nav-active-bg); color: var(--acc); border-color: var(--acc); font-weight: 600; }
.tip {
  padding: 6px 10px 6px 15px; border-radius: var(--radius-s); font-size: 12px; color: var(--warn);
  background: color-mix(in srgb, var(--warn) 8%, var(--panel));
  border: 1px solid color-mix(in srgb, var(--warn) 28%, var(--panel));
}
.tip .btn { border: 0; color: inherit; }
.layout { grid-template-columns: minmax(0, 1fr) clamp(270px, 21%, 306px); align-items: start; }
.list { min-width: 0; container-type: inline-size; }
.overview .card-head { border: 0; padding-bottom: 0; }
.overview .seg button { padding: 0 10px; }
.totals { color: var(--dim); font-size: 12px; gap: 6px 22px; margin-bottom: 10px; }
.totals b { font-size: 20px; margin-left: 3px; color: var(--txt); vertical-align: -1px; }
.totals .rate { color: var(--ok); }
.error { color: var(--bad); }
.counter { font-size: 12px; padding: 12px 2px 8px; }
.table-wrap { max-height: max(450px, 64vh); }
.tbl :is(th, td) { text-align: center; padding: 9px 6px; }
.tbl small { display: block; font: 10.5px/1.6 var(--sans); color: var(--dim); }
.account strong { font-size: 13px; font-weight: 600; }
.account small { margin-top: 2px; font: 11.5px/1.5 var(--mono); }
.tbl .price { font-weight: 600; }
.tbl .pending { background: color-mix(in srgb, var(--bad) 5%, var(--panel)); }
.tbl .row { justify-content: center; }
.result { padding: 5px; border-radius: var(--radius-s); color: var(--dim); }
.result.error {
  color: var(--bad); background: color-mix(in srgb, var(--bad) 6%, transparent);
  border: 1px solid color-mix(in srgb, var(--bad) 25%, transparent);
}
.result.won { color: var(--ok); }
.result.trading { color: var(--acc); }
.result b::before { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin: 0 5px 2px 0; background: currentColor; }
.note, .name { margin: auto; width: 80px; }
.name { width: 56px; }
.tbl .compact { display: none; }
dialog { background: transparent; padding: 0; border: 0; width: min(420px, 94vw); color: var(--txt); }
dialog::backdrop { background: color-mix(in srgb, var(--txt) 22%, transparent); backdrop-filter: blur(3px); }
.modal-head h3 { margin: 0; }
@container (max-width: 1090px) {
  .tools .search { width: 178px; }
  .filters .card-head { gap: 7px; padding: 9px 12px; }
}
@container (max-width: 960px) {
  .layout { grid-template-columns: minmax(0, 1fr); }
  .tools { flex: 1 1 100%; }
  .tools .search { flex: 1; min-width: 175px; }
}
@container (max-width: 1030px) {
  .tbl :is(.type-col, .qq-col, .operator-col) { display: none; }
  .tbl .compact { display: block; }
  .tbl :is(th, small) .compact { display: inline; }
  .tbl :is(th, td) { padding: 7px 4px; }
  .tbl .btn { padding: 0 6px; }
  .tbl .row { gap: 4px; }
  .note { width: 62px; }
}
@container (max-width: 800px) {
  .tbl .product-col { display: none; }
  .totals { gap: 6px 15px; }
}
@container (max-width: 620px) {
  .dates { flex: 1 1 100%; }
  .dates .input { flex: 1; min-width: 0; }
  .overview .seg { flex: 1 1 100%; }
  .overview .seg button { padding: 0 6px; flex: 1; }
  .totals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
  .totals b { display: block; margin: 0; font-size: 17px; }
  .chip { padding: 0 8px; }
}
</style>
