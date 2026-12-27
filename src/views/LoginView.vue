<script setup>
import { ref } from 'vue'
import { login } from '../lib/auth.js'
import { theme, toggleTheme } from '../lib/core.js'

const username = ref('')
const password = ref('')
const visible = ref(false)
const busy = ref(false)
const error = ref('')
async function submit() {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try {
    await login(username.value, password.value)
  } catch (e) {
    error.value = e.status === 401 ? '账号或密码错误，请重新输入' : '连接登录服务失败，请稍后重试'
    busy.value = false
  }
}
</script>

<template>
  <main class="login">
    <button class="btn ghost sm theme" @click="toggleTheme">{{ theme === 'dark' ? '浅色' : '深色' }}模式</button>
    <form class="card login-card" @submit.prevent="submit">
      <div class="row"><div class="brand-logo">蟹</div><b class="brand-name">px_catch_account</b></div>
      <h1>登录管理台</h1>
      <div class="field">
        <label for="username">账号</label>
        <input id="username" v-model.trim="username" class="input" placeholder="请输入账号"
          name="username" autocomplete="username" maxlength="32" required autofocus />
      </div>
      <div class="field">
        <label for="password">密码</label>
        <div class="password">
          <input id="password" v-model="password" class="input" :type="visible ? 'text' : 'password'"
            placeholder="请输入密码" name="password" autocomplete="current-password" maxlength="128" required />
          <button type="button" class="btn ghost sm" :aria-pressed="visible" @click="visible = !visible">
            {{ visible ? '隐藏' : '显示' }}
          </button>
        </div>
      </div>
      <div class="error" role="alert">{{ error }}</div>
      <button type="submit" class="btn primary submit" :disabled="busy">{{ busy ? '登录中…' : '登录' }}</button>
    </form>
  </main>
</template>

<style scoped>
.login {
  display: grid; place-items: center; overflow: auto; height: 100dvh; padding: 64px 20px;
  background: radial-gradient(ellipse at 50% 5%, color-mix(in srgb, var(--acc) 11%, transparent), transparent 67%);
}
.theme { position: absolute; top: 18px; right: 20px; }
.login-card { width: min(390px, 100%); padding: clamp(24px, 5vw, 36px); box-shadow: var(--shadow); }
h1 { font-size: 23px; letter-spacing: .03em; margin: 25px 0 20px; }
.field + .field { margin-top: 16px; }
label { font-size: 13px; }
.input, .submit { height: 42px; width: 100%; font-size: 14px; }
.password { position: relative; }
.password .input { padding-right: 60px; }
.password button { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); border: 0; color: var(--acc); }
.error { color: var(--bad); line-height: 34px; min-height: 34px; font-size: 12px; }
</style>
