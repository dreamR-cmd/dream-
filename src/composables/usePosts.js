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

// 只注册文章里会用到的语言，避免把整个 highlight.js 打进包里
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

/**
 * 读取 src/posts 下所有 .md 文件（构建时静态收集，无需后端）
 */
const modules = import.meta.glob('../posts/*.md', {
  query: '?raw',
  import: 'default',
  eager: true
})

/** 解析文件头部的 frontmatter（支持 key: value 与 key: [a, b]） */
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
      } catch {
        /* fallthrough */
      }
    }
    return md.utils.escapeHtml(code)
  }
})

/** 渲染 markdown，同时返回 HTML 与目录 */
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

/** 粗略估算阅读时长与字数（中文按字，英文按词） */
function calcStats(text) {
  const chinese = (text.match(/[\u4e00-\u9fa5]/g) || []).length
  const words = (text.replace(/[\u4e00-\u9fa5]/g, ' ').match(/[a-zA-Z0-9_]+/g) || []).length
  return {
    chars: chinese + words,
    minutes: Math.max(1, Math.round(chinese / 320 + words / 220))
  }
}

const posts = Object.entries(modules)
  .map(([path, raw]) => {
    const slug = path.split('/').pop().replace(/\.md$/, '')
    const { data, body } = parseFrontmatter(raw)
    const { html, toc } = render(body)
    const stats = calcStats(body)

    return {
      slug,
      title: data.title || slug,
      date: data.date || '',
      summary: data.summary || '',
      tags: data.tags || [],
      html,
      toc,
      minutes: stats.minutes,
      chars: stats.chars
    }
  })
  .sort((a, b) => (a.date < b.date ? 1 : -1))

const tagCounts = posts.reduce((acc, post) => {
  post.tags.forEach((tag) => {
    acc[tag] = (acc[tag] || 0) + 1
  })
  return acc
}, {})

export const allPosts = posts

export const allTags = Object.entries(tagCounts)
  .map(([name, count]) => ({ name, count }))
  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

export const archive = posts.reduce((acc, post) => {
  const year = (post.date || '').slice(0, 4) || '未分类'
  const group = acc.find((item) => item.year === year)
  if (group) group.posts.push(post)
  else acc.push({ year, posts: [post] })
  return acc
}, [])

export function getPost(slug) {
  return posts.find((post) => post.slug === slug)
}

export function getNeighbors(slug) {
  const index = posts.findIndex((post) => post.slug === slug)
  if (index === -1) return { prev: null, next: null }
  return {
    prev: posts[index + 1] || null,
    next: posts[index - 1] || null
  }
}

export function getRelated(post, limit = 3) {
  return posts
    .filter((item) => item.slug !== post.slug)
    .map((item) => ({
      post: item,
      score: item.tags.filter((tag) => post.tags.includes(tag)).length
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.post)
}

/** 供写作后台做实时预览 */
export function renderMarkdown(body) {
  return render(body)
}

export function formatDate(date) {
  return (date || '').replace(/-/g, ' / ')
}

/** 关键词 + 标签过滤 */
export function filterPosts({ keyword = '', tag = '' } = {}) {
  const kw = keyword.trim().toLowerCase()
  return posts.filter((post) => {
    const matchTag = !tag || post.tags.includes(tag)
    const matchKeyword =
      !kw ||
      post.title.toLowerCase().includes(kw) ||
      post.summary.toLowerCase().includes(kw) ||
      post.tags.some((item) => item.toLowerCase().includes(kw))
    return matchTag && matchKeyword
  })
}
