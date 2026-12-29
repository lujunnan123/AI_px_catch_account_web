<script setup>
import { ref, onMounted, nextTick } from 'vue'
import { http, toast } from '../lib/core.js'
import { currentUser, refreshIdentity } from '../lib/auth.js'

const users = ref([])
const draft = ref(null)
const dialog = ref(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const loadError = ref('')

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    users.value = (await http('GET', '/api/admin/users')).users
  } catch (e) {
    loadError.value = e.message
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function open(user) {
  draft.value = { id: user?.id, username: user?.username || '', password: '' }
  error.value = ''
  await nextTick()
  dialog.value.showModal()
}

async function save() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  const { id, username, password } = draft.value
  try {
    await http('POST', '/api/admin/users' + (id ? '/' + id : ''), { username, password })
    if (id === currentUser.id) return refreshIdentity()
    dialog.value.close()
    toast(id ? '已更新账号' : '已新增用户', 'ok')
    await load()
  } catch (e) {
    error.value = e.message.replace(/^HTTP \d+：/, '')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="card">
    <div class="card-head">
      <h3>登录账号</h3><span class="sub">共 {{ users.length }} 个</span>
      <div class="spacer"></div>
      <button class="btn primary" @click="open()">＋ 新增用户</button>
    </div>
    <div v-if="loadError" class="empty" role="alert">{{ loadError }} <button class="btn sm" @click="load">重试</button></div>
    <div v-else-if="loading" class="empty">正在读取…</div>
    <div v-else class="table-wrap">
      <table class="tbl">
        <thead><tr><th>登录账号</th><th>角色</th><th>访问权限</th><th>操作</th></tr></thead>
        <tbody>
          <tr v-for="user in users" :key="user.id">
            <td><b>{{ user.username }}</b> <small v-if="user.id === currentUser.id" class="dim">当前账号</small></td>
            <td><span class="badge" :class="{ acc: user.role === 'admin' }">{{ user.role === 'admin' ? '管理员' : '普通用户' }}</span></td>
            <td>{{ user.role === 'admin' ? '全部页面 · 可管理用户与编辑核单' : '抢号核单 · 可查看密码与处理状态' }}</td>
            <td><button class="btn sm" @click="open(user)">编辑账号</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <dialog ref="dialog" aria-labelledby="user-title" @close="draft = null" @cancel="saving && $event.preventDefault()">
    <form v-if="draft" class="modal" @submit.prevent="save">
      <div class="modal-head"><h3 id="user-title">{{ draft.id ? '编辑账号' : '新增普通用户' }}</h3></div>
      <div class="modal-body">
        <div class="field">
          <label for="user-name">登录账号</label>
          <input id="user-name" v-model.trim="draft.username" class="input" maxlength="32" autocomplete="off" required autofocus />
        </div>
        <div class="field">
          <label for="user-pass">{{ draft.id ? '新密码（留空保持不变）' : '登录密码' }}</label>
          <input id="user-pass" v-model="draft.password" class="input" type="password" autocomplete="new-password"
            placeholder="8–128 位" minlength="8" maxlength="128" :required="!draft.id" />
        </div>
        <div class="dim">{{ draft.id ? '保存后，此账号需要重新登录。' : '新增用户可访问抢号核单：查看密码、筛选并处理待处理状态。' }}</div>
        <div v-if="error" role="alert" style="color: var(--bad)">{{ error }}</div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn" :disabled="saving" @click="dialog.close()">取消</button>
        <button class="btn primary" :disabled="saving">{{ saving ? '保存中…' : '保存' }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
dialog { width: min(420px, 94vw); border: 0; padding: 0; background: transparent; color: var(--txt); }
dialog::backdrop { background: rgba(15, 23, 42, .42); backdrop-filter: blur(3px); }
</style>
