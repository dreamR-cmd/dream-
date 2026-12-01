import { computed, reactive } from 'vue'
import MarkdownIt from 'markdown-it'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import ini from 'highlight.js/lib/languages/ini'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import nginx from 'highlight.js/lib/languages/nginx'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'

hljs.registerLanguage('bash', bash)
hljs.registerLanguage('css', css)
hljs.registerLanguage('dockerfile', dockerfile)
hljs.registerLanguage('ini', ini)
hljs.registerLanguage('java', java)
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('json', json)
hljs.registerLanguage('nginx', nginx)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('yaml', yaml)

// ---------- Markdown 解析/渲染 ----------
function parseFrontmatter(raw) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw)
  if (!match) return { data: {}, body: raw }

  const data = {}
  for (const line of match[1].split(/\r?\n/)) {
    const index = line.indexOf(':')
    if (index === -1) continue
    const key = line.slice(0, index).trim()
    let value = line.slice(index + 1).trim()
    if (!key) continue

    if (/^\[.*\]$/.test(value)) {
      data[key] = value
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean)
    } else {
      data[key] = value.replace(/^["']|["']$/g, '')
    }
  }
  return { data, body: raw.slice(match[0].length) }
}

function slugify(text, used) {
  const base =
    text
      .toLowerCase()
      .trim()
      .replace(/[^\w\u4e00-\u9fa5\s-]/g, '')
      .replace(/\s+/g, '-') || 'section'
  let slug = base
  let i = 1
  while (used.has(slug)) slug = `${base}-${i++}`
  used.add(slug)
  return slug
}

const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  highlight(code, lang) {
    if (lang && hljs.getLanguage(lang)) {
      try {
        return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
      } catch { /* fallthrough */ }
    }
    return md.utils.escapeHtml(code)
  }
})

function render(body) {
  const tokens = md.parse(body, {})
  const used = new Set()
  const toc = []

  tokens.forEach((token, index) => {
    if (token.type === 'heading_open' && (token.tag === 'h2' || token.tag === 'h3')) {
      const inline = tokens[index + 1]
      const text = (inline?.children || [])
        .filter((child) => child.type === 'text' || child.type === 'code_inline')
        .map((child) => child.content)
        .join('')
        .trim()
      const id = slugify(text, used)
      token.attrSet('id', id)
      toc.push({ id, text, level: Number(token.tag.slice(1)) })
    }
  })

  return { html: md.renderer.render(tokens, md.options, {}), toc }
}

function calcStats(text) {
  const chinese = (text.match(/[\u4e00-\u9fa5]/g) || []).length
  const words = (text.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[a-zA-Z0-9_]+/g) || []).length
  return {
    chars: chinese + words,
    minutes: Math.max(1, Math.round(chinese / 320 + words / 220))
  }
}

// ---------- 运行时状态 ----------
const isDev = import.meta.env.DEV
const API = '/api/posts'

const state = reactive({
  list: [],        // 只有元信息 [{ slug, title, date, tags, summary }]
  details: {},     // slug -> 完整 post（含 html, toc, minutes, chars）
  loaded: false,
  error: ''
})

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`请求失败：${res.status}`)
  return res.json()
}

/** 构建完整 post 对象（带渲染后的 html / toc / 统计） */
function buildFullPost(meta, content = '') {
  const { html, toc } = render(content)
  const stats = calcStats(content)
  return {
    slug: meta.slug,
    title: meta.title || meta.slug,
    date: meta.date || '',
    tags: meta.tags || [],
    summary: meta.summary || '',
    html,
    toc,
    minutes: stats.minutes,
    chars: stats.chars
  }
}

// ---------- Dev 环境：本地文件系统 ----------
function loadFromDev() {
  const modules = import.meta.glob('../posts/*.md', {
    query: '?raw',
    import: 'default',
    eager: true
  })

  const entries = Object.entries(modules).map(([path, raw]) => {
    const slug = path.split('/').pop().replace(/\.md$/, '')
    const { data, body } = parseFrontmatter(raw)
    return {
      slug,
      title: data.title || slug,
      date: data.date || '',
      tags: data.tags || [],
      summary: data.summary || '',
      _body: body
    }
  })

  entries.sort((a, b) => (a.date < b.date ? 1 : -1))

  // 列表只用元信息
  state.list = entries.map(({ _body, ...meta }) => meta)

  // 全部预渲染到 details
  entries.forEach((entry) => {
    const { _body, ...meta } = entry
    state.details[entry.slug] = buildFullPost(meta, _body)
  })

  state.loaded = true
}

// ---------- 生产环境：fetch Worker API ----------
async function loadFromApi() {
  try {
    const data = await fetchJson(API)
    state.list = (data.posts || []).sort((a, b) => (a.date < b.date ? 1 : -1))
    state.loaded = true
  } catch (err) {
    state.error = err.message
    throw err
  }
}

/** 初始化应用数据，main.js 在 mount 前调用 */
export async function init() {
  if (state.loaded) return
  if (isDev) {
    loadFromDev()
  } else {
    await loadFromApi()
  }
}

/** 懒加载单篇文章详情（生产环境按需 fetch） */
export async function ensurePost(slug) {
  if (state.details[slug]) return state.details[slug]
  if (isDev) return state.details[slug] || null

  try {
    const { post } = await fetchJson(`${API}/${slug}`)
    state.details[slug] = buildFullPost(post, post.content || '')
    return state.details[slug]
  } catch (err) {
    return null
  }
}

// ---------- 导出的 computed（视图层用） ----------
const sortedList = computed(() =>
  [...state.list].sort((a, b) => (a.date < b.date ? 1 : -1))
)

export const allPosts = computed(() => {
  // 优先用 details 里的完整数据（含 html/toc）
  return sortedList.value.map((item) => state.details[item.slug] || item)
})

export const allTags = computed(() => {
  const counts = {}
  state.list.forEach((post) => {
    ;(post.tags || []).forEach((tag) => {
      counts[tag] = (counts[tag] || 0) + 1
    })
  })
  return Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
})

export const archive = computed(() =>
  sortedList.value.reduce((acc, post) => {
    const year = (post.date || '').slice(0, 4) || '未分类'
    const group = acc.find((item) => item.year === year)
    if (group) group.posts.push(post)
    else acc.push({ year, posts: [post] })
    return acc
  }, [])
)

/** 同步获取 post（详情未加载时返回占位并触发懒加载） */
export function getPost(slug) {
  if (state.details[slug]) return state.details[slug]
  // 异步触发加载，但返回占位让 Vue 先渲染
  ensurePost(slug).catch(() => {})
  const meta = state.list.find((p) => p.slug === slug)
  if (!meta) return null
  return { ...meta, html: '', toc: [], minutes: 0, chars: 0, _loading: true }
}

export function getNeighbors(slug) {
  const index = sortedList.value.findIndex((post) => post.slug === slug)
  if (index === -1) return { prev: null, next: null }
  return {
    prev: sortedList.value[index + 1] || null,
    next: sortedList.value[index - 1] || null
  }
}

export function getRelated(post, limit = 3) {
  return sortedList.value
    .filter((item) => item.slug !== post.slug)
    .map((item) => ({
      post: item,
      score: (item.tags || []).filter((tag) => post.tags?.includes(tag)).length
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.post)
}

export function renderMarkdown(body) {
  return render(body)
}

export function formatDate(date) {
  return (date || '').replace(/-/g, ' / ')
}

export function filterPosts({ keyword = '', tag = '' } = {}) {
  const kw = keyword.trim().toLowerCase()
  return sortedList.value.filter((post) => {
    const matchTag = !tag || (post.tags || []).includes(tag)
    const matchKeyword =
      !kw ||
      (post.title || '').toLowerCase().includes(kw) ||
      (post.summary || '').toLowerCase().includes(kw) ||
      (post.tags || []).some((item) => item.toLowerCase().includes(kw))
    return matchTag && matchKeyword
  })
}

export { state as _postsState }
