<script setup>
import { computed, onMounted, ref } from 'vue'
import { useAppStore } from '../stores/app.js'
import { download, fmtMoney, toast, confirmDialog } from '../lib/core.js'
import PageHead from '../components/PageHead.vue'

const store = useAppStore()

onMounted(async function () {
  await store.syncPricebook()
})

const CATS = [
  { name: '红皮', key: 'red', field: 'bare', combo: true },
  { name: '金皮', key: 'gold', field: 'single', combo: true },
  { name: '刀皮', key: 'knife', field: 'single', combo: true },
  { name: '砖皮', key: 'weaponSkins', field: 'price', combo: false },
  { name: '流动资产', key: 'liquid', field: 'rate', combo: false }
]

const TRIAL_SAMPLE =
  '总资产：137.2M，哈夫币：707W，红皮1，刀皮3，传说武器36，史诗武器46，武器皮肤282；烽火60级：钻石Ⅳ，战场28级：军士长Ⅳ，【安全箱】S11顶级安全箱；【干员皮肤7】威龙凌霄戍卫，乌鲁鲁荒原猎手，银翼未结卷宗，疾风西部往事，无名守夜人，蜂医医生，骇爪骇客少女；【传说典藏武器1】ASVal突击步枪-悬赏令（优品B）(木质)；【近战皮肤3】近战武器-处刑者，近战武器-坠星者，近战武器-黑鹰；【货币】10三角币，4曼德尔币，708三角券，流动资产99.3M，不动资产37.9M【QQ登录】【不可二次实名】【官方截图】'

/* ---------------- 手动试算 ---------------- */
const trialTitle = ref('')
const trialPrice = ref('—')
const trialSub = ref('点「开始试算」出价')
const trialDetail = ref('明细：逐项计价、识别到的属性、未收录提醒')

function trialSample() {
  trialTitle.value = TRIAL_SAMPLE
}
function trialClear() {
  trialTitle.value = ''
  trialPrice.value = '—'
  trialSub.value = '点「开始试算」出价'
  trialDetail.value = '明细：逐项计价、识别到的属性、未收录提醒'
}
async function trialQuote() {
  const title = (trialTitle.value || '').trim()
  if (!title) return toast('先粘贴一条标题', 'warn')
  const r = await store.quoteTrial(title)
  const d = r.data || {}
  trialPrice.value = d.hit ? fmtMoney(d.price) : '—'
  if (d.hit) {
    const hasRange = d.low != null && d.high != null && Number(d.low) !== Number(d.high)
    trialSub.value = '试算结果' + (hasRange ? ' · 区间 ' + fmtMoney(d.low) + ' ~ ' + fmtMoney(d.high) : '')
  } else {
    trialSub.value = r.msg || '未命中'
  }
  trialDetail.value = d.detail || r.msg || ''
  store.addLog(r.ok === false ? 'warn' : 'info', '试算：' + (r.msg || ''))
  store.persist()
}

/* ---------------- 价目表 ---------------- */
const selected = ref([]) // ['red:0', ...]

const rows = computed(function () {
  const book = store.pricebook || {}
  const filter = (store._ui && store._ui.bookFilter) || 'all'
  const out = []
  CATS.forEach(function (c) {
    if (filter !== 'all' && filter !== c.key) return
    const arr = Array.isArray(book[c.key]) ? book[c.key] : []
    arr.forEach(function (it, idx) {
      out.push({
        key: c.key,
        catName: c.name,
        idx: idx,
        field: c.field,
        combo: c.combo,
        nameField: c.key === 'liquid' ? 'label' : 'name',
        item: it || {}
      })
    })
  })
  return out
})

const discText = computed(function () {
  const d = store.pricebook && store.pricebook.discounts
  const v = d && typeof d.cannotSecond === 'number' ? d.cannotSecond : 0.9
  return Number(v).toFixed(2)
})

async function onDiscChange(e) {
  let dv = Number(e.target.value)
  if (!isFinite(dv)) dv = 0.9
  dv = Math.round(Math.min(1, Math.max(0.3, dv)) * 100) / 100
  if (!store.pricebook.discounts || typeof store.pricebook.discounts !== 'object') {
    store.pricebook.discounts = {}
  }
  store.pricebook.discounts.cannotSecond = dv
  e.target.value = dv.toFixed(2)
  store.persist()
  const r = await store.savePricebook(true)
  if (r && r.ok === false) {
    return toast('折扣已改到本地，但后端保存失败：' + (r.msg || ''), 'bad', 4000)
  }
  store.addLog('info', '不可二次折扣已设为 ×' + dv.toFixed(2) + '（下次试算/估价生效）')
  toast('不可二次折扣已设为 ×' + dv.toFixed(2), 'ok')
}
async function savePriceEdits() {
  const r = await store.savePricebook(true)
  if (r && r.ok === false) {
    toast('价目表修改未保存到后端：' + (r.msg || ''), 'bad', 4000)
  }
}

function isSel(r) {
  return selected.value.indexOf(r.key + ':' + r.idx) >= 0
}
function toggleSel(r, on) {
  const k = r.key + ':' + r.idx
  if (on) {
    if (selected.value.indexOf(k) < 0) selected.value.push(k)
  } else {
    selected.value = selected.value.filter(function (x) { return x !== k })
  }
}
async function addItem() {
  store.addBookItem(store._ui.newCat || 'red')
  await savePriceEdits()
  toast('已添加道具', 'ok', 1500)
}
async function deleteSelected() {
  const list = rows.value
    .filter(function (r) { return isSel(r) })
    .map(function (r) { return { cat: r.key, idx: r.idx } })
  if (!list.length) return toast('先在表格左侧勾选要删除的行', 'warn')
  store.deleteBookItems(list)
  selected.value = []
  await savePriceEdits()
  toast('已删除选中项', 'ok')
}
async function saveBook() {
  await store.savePricebook()
}
async function resetBook() {
  const ok = await confirmDialog('恢复默认', '这会用引擎内置的价目表覆盖当前表格，确定？', true)
  if (!ok) return
  const r = await store.resetPricebook()
  if (r && r.ok === false) return toast(r.msg || '恢复默认价目表失败', 'bad', 3500)
  selected.value = []
  toast((r && r.msg) || '已恢复引擎默认价目表', 'ok', 3000)
}
function exportBook() {
  download('三角洲价目表.json', JSON.stringify(store.pricebook, null, 2), 'application/json')
  toast('价目表已导出', 'ok')
}

const fileInput = ref(null)
function pickImport() {
  if (fileInput.value) {
    fileInput.value.value = ''
    fileInput.value.click()
  }
}
function onImportChange(e) {
  const f = e.target.files && e.target.files[0]
  if (!f) return
  const rd = new FileReader()
  rd.onload = async function () {
    try {
      const data = JSON.parse(rd.result)
      const res = await store.importPricebook(data, f.name)
      selected.value = []
      if (res.saved) {
        toast('已导入 ' + res.hit + ' 类，共 ' + res.total + ' 项（折扣 ' + res.discTxt + '）并同步后端', 'ok', 4000)
      } else {
        toast('已导入到本地，但同步后端失败：' + (res.saveMsg || ''), 'bad', 4500)
      }
    } catch (err) {
      toast('导入失败：' + (err.message || err), 'bad', 4000)
    }
  }
  rd.readAsText(f, 'utf-8')
}
</script>

<template>
  <div>
    <PageHead title="估价" desc="手动试算 / 价目表" />

    <!-- ① 手动试算（置于价目表上方，同原程序 GUI） -->
    <div class="card">
      <div class="card-head">
        <h3>手动试算</h3>
        <span class="sub">粘贴螃蟹账号标题，验证价目表准不准</span>
      </div>
      <div class="card-body">
        <textarea
          class="textarea"
          id="trialTitle"
          rows="4"
          v-model="trialTitle"
          placeholder="把螃蟹商品页的标题整段粘进来，例如：
总资产：137.2M，哈夫币：707W，红皮1，刀皮3，传说武器36，史诗武器46，烽火60级…
【干员皮肤7】威龙凌霄戍卫…【近战皮肤3】处刑者、坠星者、黑鹰…【QQ登录】【不可二次实名】"
        ></textarea>
        <div class="row mt-2">
          <button class="btn primary" @click="trialQuote">▶ 开始试算</button>
          <button class="btn ghost" @click="trialSample">填入示例</button>
          <button class="btn ghost" @click="trialClear">清空</button>
        </div>
        <div class="trial-res mt-3">
          <div class="trial-price">
            <div class="v" id="trialPrice">{{ trialPrice }}</div>
            <div class="s" id="trialSub">{{ trialSub }}</div>
          </div>
          <pre class="trial-detail" id="trialDetail">{{ trialDetail }}</pre>
        </div>
      </div>
    </div>

    <!-- ② 价目表 -->
    <div class="card mt-2">
      <div class="card-head">
        <h3>价目表</h3>
        <span class="sub">单价 = 裸号价；组合价 = 多个同类道具打包时的价</span>
        <div class="spacer"></div>
        <span class="head-ctl">
          <span class="dim small">不可二次</span>
          <span class="dim2">×</span>
          <input
            class="input mono"
            style="width: 74px; height: 26px; padding: 0 6px"
            type="number"
            min="0.30"
            max="1"
            step="0.01"
            :value="discText"
            title="标「不可二次实名」的号按这个系数打折；1.00 = 不打折。改完立即生效，试算马上生效。"
            @change="onDiscChange"
          />
        </span>
        <button class="btn sm" title="从外部 JSON 导入整张价目表（红皮 / 金皮 / 刀皮 / 砖皮 / 流动资产 + 折扣）" @click="pickImport">导入 JSON</button>
        <button class="btn sm" title="把当前价目表存成 JSON，可直接改完再导入" @click="exportBook">导出 JSON</button>
        <input ref="fileInput" type="file" accept=".json,application/json" style="display: none" @change="onImportChange" />
      </div>
      <div class="card-body" style="padding-bottom: 0">
        <div class="row" style="margin-bottom: 10px">
          <span class="dim small">新增分类</span>
          <select class="select" style="width: 110px" v-model="store._ui.newCat">
            <option value="red">红皮</option>
            <option value="gold">金皮</option>
            <option value="knife">刀皮</option>
            <option value="weaponSkins">砖皮</option>
            <option value="liquid">流动资产</option>
          </select>
          <button class="btn sm" @click="addItem">＋ 添加道具</button>
          <button class="btn sm" @click="deleteSelected">－ 删除选中</button>
          <div class="spacer"></div>
          <span class="dim small">筛选</span>
          <select class="select" style="width: 110px" v-model="store._ui.bookFilter">
            <option value="all">全部</option>
            <option value="red">红皮</option>
            <option value="gold">金皮</option>
            <option value="knife">刀皮</option>
            <option value="weaponSkins">砖皮</option>
            <option value="liquid">流动资产</option>
          </select>
          <button class="btn sm" @click="saveBook">保存价目表</button>
          <button class="btn sm" @click="resetBook">恢复引擎默认</button>
        </div>
      </div>
      <div class="table-wrap" style="max-height: 460px">
        <table class="tbl">
          <thead>
            <tr>
              <th></th>
              <th>分类</th>
              <th>道具名</th>
              <th class="num">单价 ¥</th>
              <th class="num">组合价 ¥</th>
            </tr>
          </thead>
          <tbody>
            <template v-if="rows.length">
              <tr v-for="r in rows" :key="r.key + ':' + r.idx">
                <td style="width: 28px">
                  <input type="checkbox" class="book-sel" :checked="isSel(r)" @change="toggleSel(r, $event.target.checked)" />
                </td>
                <td>{{ r.catName }}</td>
                <td>
                  <input class="input" v-model="store.pricebook[r.key][r.idx][r.nameField]" @change="savePriceEdits" />
                </td>
                <td style="width: 120px">
                  <input class="input mono" type="number" v-model.number="store.pricebook[r.key][r.idx][r.field]" @change="savePriceEdits" />
                </td>
                <td style="width: 120px">
                  <input
                    v-if="r.combo"
                    class="input mono"
                    type="number"
                    v-model.number="store.pricebook[r.key][r.idx].combo"
                    @change="savePriceEdits"
                  />
                  <span v-else class="dim2">—</span>
                </td>
              </tr>
            </template>
            <tr v-else><td colspan="5"><div class="empty"><span class="big">◌</span>暂无道具</div></td></tr>
          </tbody>
        </table>
      </div>
      <div class="dim small" style="padding: 8px 16px">共 {{ rows.length }} 项</div>
    </div>
  </div>
</template>
