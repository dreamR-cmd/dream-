<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { renderMarkdown } from '@/composables/usePosts'

const isDev = import.meta.env.DEV
// 本地走 Vite 插件的文件读写，线上走 Pages Functions 提交到 GitHub
const API = isDev ? '/__admin__/posts' : '/api/posts'
// 保存 md 会触发 Vite 整页刷新，用 sessionStorage 记住正在编辑的文章
const LAST_KEY = 'admin:last-slug'
// 线上模式的访问密码，对应 Cloudflare 环境变量 ADMIN_PASSWORD
const PASSWORD_KEY = 'admin:password'
const EXPIRE_MS = 2 * 60 * 60 * 1000 // 2 小时

function readStoredPassword() {
  const raw = localStorage.getItem(PASSWORD_KEY)
  if (!raw) return ''
  try {
    const data = JSON.parse(raw)
    if (!data?.pwd || !data?.ts) {
      localStorage.removeItem(PASSWORD_KEY)
      return ''
    }
    if (Date.now() - data.ts > EXPIRE_MS) {
      localStorage.removeItem(PASSWORD_KEY)
      return ''
    }
    return data.pwd
  } catch {
    localStorage.removeItem(PASSWORD_KEY)
    return ''
  }
}

function storePassword(pwd) {
  localStorage.setItem(PASSWORD_KEY, JSON.stringify({ pwd, ts: Date.now() }))
}

const password = ref(isDev ? '' : readStoredPassword())
const authed = ref(isDev || Boolean(password.value))
const authError = ref('')
const checking = ref(false)

const posts = ref([])
const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const toast = ref('')
const currentSlug = ref('')
const slugTouched = ref(false)
const showPreview = ref(false)

const form = reactive({
  slug: '',
  title: '',
  date: new Date().toISOString().slice(0, 10),
  tags: '',
  summary: '',
  content: ''
})

const previewHtml = computed(() => (showPreview.value ? renderMarkdown(form.content).html : ''))

let toastTimer = null
let expireTimer = null

function notify(message) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 2400)
}

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    headers: {
      'Content-Type': 'application/json',
      ...(isDev ? {} : { 'X-Admin-Password': password.value })
    },
    ...options
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const error = new Error(data.message || '请求失败')
    error.status = res.status
    throw error
  }
  // 请求成功则续期密码（滑动窗口）
  if (!isDev) storePassword(password.value)
  return data
}

async function login() {
  if (!password.value) {
    authError.value = '请输入访问密码'
    return
  }

  checking.value = true
  authError.value = ''
  storePassword(password.value)

  try {
    const data = await api('')
    posts.value = data.posts
    loadError.value = ''
    authed.value = true
  } catch (error) {
    localStorage.removeItem(PASSWORD_KEY)
    authed.value = false
    authError.value = error.status === 401 ? '密码错误' : error.message
  } finally {
    checking.value = false
  }
}

function logout() {
  localStorage.removeItem(PASSWORD_KEY)
  password.value = ''
  authed.value = false
  authError.value = ''
  posts.value = []
  resetForm()
}

async function loadList() {
  loading.value = true
  try {
    const data = await api('')
    posts.value = data.posts
    loadError.value = ''
  } catch (error) {
    if (error.status === 401) {
      logout()
      authError.value = '密码已失效，请重新输入'
      return
    }
    loadError.value = error.message
    notify(error.message)
  } finally {
    loading.value = false
  }
}

function resetForm() {
  currentSlug.value = ''
  slugTouched.value = false
  sessionStorage.removeItem(LAST_KEY)
  Object.assign(form, {
    slug: '',
    title: '',
    date: new Date().toISOString().slice(0, 10),
    tags: '',
    summary: '',
    content: ''
  })
  showPreview.value = false
}

async function openPost(slug) {
  try {
    const { post } = await api(`/${slug}`)
    currentSlug.value = post.slug
    slugTouched.value = true
    Object.assign(form, {
      slug: post.slug,
      title: post.title || '',
      date: post.date || '',
      tags: (post.tags || []).join(', '),
      summary: post.summary || '',
      content: post.content || ''
    })
    showPreview.value = false
  } catch (error) {
    notify(error.message)
  }
}

/** 英文标题自动转成文件名，中文标题落到时间戳 */
function slugFromTitle(title) {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return ascii || `post-${Date.now().toString(36)}`
}

function onTitleInput() {
  if (!slugTouched.value) form.slug = slugFromTitle(form.title)
}

function onSlugInput() {
  slugTouched.value = true
}

async function save() {
  if (!form.title.trim()) return notify('请填写标题')
  if (!form.slug.trim()) return notify('请填写文件名')
  if (!form.date) return notify('请选择日期')

  const payload = {
    slug: form.slug.trim(),
    title: form.title.trim(),
    date: form.date,
    tags: form.tags,
    summary: form.summary.trim(),
    content: form.content
  }

  saving.value = true
  sessionStorage.setItem(LAST_KEY, payload.slug)
  try {
    if (currentSlug.value) {
      await api(`/${currentSlug.value}`, { method: 'PUT', body: JSON.stringify(payload) })
      currentSlug.value = payload.slug
      notify('已保存修改')
    } else {
      await api('', { method: 'POST', body: JSON.stringify(payload) })
      currentSlug.value = payload.slug
      notify('已创建文章')
    }
    await loadList()
  } catch (error) {
    notify(error.message)
  } finally {
    saving.value = false
  }
}

async function remove() {
  if (!currentSlug.value) return notify('当前还没有保存过这篇文章')
  if (!window.confirm(`确定删除 ${form.slug}.md？此操作不可撤销。`)) return
  try {
    await api(`/${currentSlug.value}`, { method: 'DELETE' })
    sessionStorage.removeItem(LAST_KEY)
    resetForm()
    await loadList()
    notify('已删除')
  } catch (error) {
    notify(error.message)
  }
}

function onKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    save()
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  if (!authed.value) return
  await loadList()
  const last = sessionStorage.getItem(LAST_KEY)
  if (last && isDev) openPost(last)

  // 线上模式：每 5 分钟检查一次密码是否过期，过期则自动登出
  if (!isDev) {
    expireTimer = setInterval(() => {
      if (!readStoredPassword()) {
        logout()
        authError.value = '登录已过期，请重新输入密码'
      }
    }, 5 * 60 * 1000)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  clearTimeout(toastTimer)
  clearInterval(expireTimer)
})
</script>

<template>
  <div class="page">
    <div class="container">
      <header class="admin-head">
        <div>
          <h1 class="page-title">写作后台</h1>
          <p class="page-desc">
            <template v-if="isDev">
              文章保存为 <code>src/posts/*.md</code>，Ctrl / Cmd + S 可快速保存；保存后页面会自动刷新以同步文章数据。
            </template>
            <template v-else>
              保存会把文章提交到 GitHub 仓库，Cloudflare 重新构建后站点更新，Ctrl / Cmd + S 可快速保存。
            </template>
          </p>
        </div>
        <div class="admin-head__actions">
          <button v-if="authed && !isDev" class="link-btn" @click="logout">退出登录</button>
          <RouterLink to="/" class="admin-head__back">返回站点 →</RouterLink>
        </div>
      </header>

      <section v-if="!authed" class="login card">
        <h2>请输入访问密码</h2>
        <p>线上后台已开启密码保护，密码保存在 Cloudflare 环境变量 <code>ADMIN_PASSWORD</code> 中。</p>
        <form class="login__form" @submit.prevent="login">
          <input
            v-model="password"
            type="password"
            placeholder="访问密码"
            autocomplete="current-password"
          />
          <button class="btn btn--primary" type="submit" :disabled="checking">
            {{ checking ? '验证中…' : '进入后台' }}
          </button>
        </form>
        <p v-if="authError" class="login__error">{{ authError }}</p>
      </section>

      <template v-else>
        <div v-if="!isDev" class="mode-banner">
          <strong>线上模式</strong>
          <span>提交后需等待 Cloudflare 重新构建（约 1 分钟）才会在站点上看到更新。</span>
        </div>

        <div class="admin">
          <aside class="admin__list card">
            <button class="admin__new" @click="resetForm">＋ 新建文章</button>

            <div v-if="loading" class="admin__hint">加载中…</div>
            <div v-else-if="loadError" class="admin__hint admin__hint--error">{{ loadError }}</div>
            <div v-else-if="!posts.length" class="admin__hint">还没有文章</div>

            <ul v-else class="admin__items">
              <li v-for="item in posts" :key="item.slug">
                <button
                  class="admin__item"
                  :class="{ 'is-active': currentSlug === item.slug }"
                  @click="openPost(item.slug)"
                >
                  <span class="admin__item-title">{{ item.title }}</span>
                  <span class="admin__item-meta">{{ item.date }} · {{ item.slug }}</span>
                </button>
              </li>
            </ul>
          </aside>

          <section class="admin__editor card">
            <div class="field field--full">
              <label>标题</label>
              <input v-model="form.title" type="text" placeholder="文章标题" @input="onTitleInput" />
            </div>

            <div class="field-row">
              <div class="field">
                <label>文件名（URL 标识）</label>
                <input
                  v-model="form.slug"
                  type="text"
                  placeholder="vue3-reactivity"
                  @input="onSlugInput"
                />
              </div>
              <div class="field">
                <label>日期</label>
                <input v-model="form.date" type="date" />
              </div>
            </div>

            <div class="field field--full">
              <label>标签<span class="field__hint">英文逗号分隔</span></label>
              <input v-model="form.tags" type="text" placeholder="Vue, 前端, 源码" />
            </div>

            <div class="field field--full">
              <label>摘要</label>
              <textarea v-model="form.summary" rows="2" placeholder="一句话概括，显示在列表卡片上"></textarea>
            </div>

            <div class="field field--full">
              <div class="field__head">
                <label>正文</label>
                <button class="field__toggle" @click="showPreview = !showPreview">
                  {{ showPreview ? '关闭预览' : '实时预览' }}
                </button>
              </div>

              <div class="editor-body" :class="{ 'editor-body--split': showPreview }">
                <textarea
                  v-model="form.content"
                  class="editor-body__input"
                  spellcheck="false"
                  placeholder="## 开始写正文…"
                ></textarea>
                <div v-if="showPreview" class="markdown-body editor-body__preview" v-html="previewHtml"></div>
              </div>
            </div>

            <footer class="admin__footer">
              <div class="admin__status">
                <span v-if="currentSlug" class="tag">已保存为 {{ currentSlug }}.md</span>
                <span v-else class="tag tag--accent">未保存的新文章</span>
              </div>
              <div class="admin__actions">
                <button v-if="currentSlug" class="btn btn--ghost" @click="remove">删除</button>
                <button class="btn btn--primary" :disabled="saving" @click="save">
                  {{ saving ? '保存中…' : '保存' }}
                </button>
              </div>
            </footer>
          </section>
        </div>
      </template>
    </div>

    <transition name="toast">
      <div v-if="toast" class="toast">{{ toast }}</div>
    </transition>
  </div>
</template>

<style scoped>
.page-desc code {
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--surface-2);
  font-family: var(--mono);
  font-size: 0.88em;
}

.mode-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin-bottom: 18px;
  padding: 11px 16px;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
  border-radius: 10px;
  background: var(--accent-soft);
  color: var(--text-soft);
  font-size: 13px;
}

.mode-banner strong {
  color: var(--accent);
  font-size: 12.5px;
}

.admin-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}

.admin-head__actions {
  display: flex;
  align-items: baseline;
  gap: 16px;
  margin-bottom: 28px;
}

.admin-head__back {
  color: var(--muted);
  font-size: 13px;
}

.admin-head__back:hover {
  color: var(--accent);
}

.link-btn {
  border: none;
  background: none;
  padding: 0;
  color: var(--muted);
  font-size: 13px;
}

.link-btn:hover {
  color: #e5484d;
}

.login {
  max-width: 460px;
  padding: 32px;
}

.login h2 {
  margin: 0 0 8px;
  font-size: 20px;
}

.login p {
  margin: 0 0 18px;
  color: var(--muted);
  font-size: 13.5px;
  line-height: 1.7;
}

.login code {
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--surface-2);
  font-family: var(--mono);
  font-size: 0.88em;
}

.login__form {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.login__form input {
  flex: 1 1 180px;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: 14px;
  outline: none;
}

.login__form input:focus {
  border-color: var(--accent);
}

.login__error {
  margin: 14px 0 0;
  color: #e5484d;
  font-size: 13px;
}

.admin {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

.admin__list {
  padding: 14px;
  position: sticky;
  top: 84px;
  max-height: calc(100vh - 110px);
  overflow-y: auto;
}

.admin__new {
  width: 100%;
  padding: 9px;
  border: 1px dashed var(--border);
  border-radius: 9px;
  background: var(--surface-2);
  color: var(--accent);
  font-size: 13.5px;
  font-weight: 600;
}

.admin__new:hover {
  border-color: var(--accent);
}

.admin__hint {
  padding: 20px 6px;
  color: var(--muted);
  font-size: 13px;
  text-align: center;
}

.admin__hint--error {
  color: #e5484d;
  text-align: left;
  line-height: 1.7;
}

.admin__items {
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}

.admin__item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 9px 10px;
  border: none;
  border-radius: 8px;
  background: none;
  text-align: left;
}

.admin__item:hover {
  background: var(--surface-2);
}

.admin__item.is-active {
  background: var(--accent-soft);
}

.admin__item-title {
  color: var(--text);
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.5;
}

.admin__item.is-active .admin__item-title {
  color: var(--accent);
}

.admin__item-meta {
  color: var(--muted);
  font-family: var(--mono);
  font-size: 11px;
}

.admin__editor {
  padding: 24px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  margin-bottom: 16px;
}

.field--full {
  width: 100%;
}

.field-row {
  display: flex;
  gap: 14px;
}

.field label {
  color: var(--text-soft);
  font-size: 13px;
  font-weight: 600;
}

.field__hint {
  margin-left: 8px;
  color: var(--muted);
  font-size: 11.5px;
  font-weight: 400;
}

.field__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.field__toggle {
  border: none;
  background: none;
  color: var(--accent);
  font-size: 12.5px;
}

.field input,
.field textarea {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: 14px;
  outline: none;
  transition: border-color 0.15s ease;
}

.field input:focus,
.field textarea:focus {
  border-color: var(--accent);
}

.editor-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
}

.editor-body--split {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.editor-body__input {
  min-height: 420px;
  padding: 14px 16px !important;
  font-family: var(--mono) !important;
  font-size: 13px !important;
  line-height: 1.75 !important;
  resize: vertical;
  tab-size: 2;
}

.editor-body__preview {
  max-height: 640px;
  padding: 6px 18px;
  border: 1px solid var(--border);
  border-radius: 9px;
  overflow-y: auto;
  background: var(--surface);
}

.admin__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}

.admin__actions {
  display: flex;
  gap: 10px;
}

.btn {
  padding: 9px 20px;
  border: 1px solid transparent;
  border-radius: 9px;
  font-size: 13.5px;
  font-weight: 600;
}

.btn--primary {
  background: var(--accent);
  color: #fff;
}

.btn--primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn--ghost {
  border-color: var(--border);
  background: var(--surface);
  color: var(--muted);
}

.btn--ghost:hover {
  border-color: #e5484d;
  color: #e5484d;
}

.toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 80;
  padding: 10px 18px;
  border-radius: 10px;
  background: var(--text);
  color: var(--bg);
  font-size: 13.5px;
  box-shadow: 0 12px 30px -12px rgba(0, 0, 0, 0.4);
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

@media (max-width: 900px) {
  .admin {
    grid-template-columns: minmax(0, 1fr);
  }

  .admin__list {
    position: static;
    max-height: 240px;
  }

  .editor-body--split {
    grid-template-columns: minmax(0, 1fr);
  }

  .field-row {
    flex-direction: column;
    gap: 0;
  }
}
</style>
