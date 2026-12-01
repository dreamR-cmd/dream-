/**
 * Worker 入口：同时处理静态资源和后台 API
 * Worker 静态资源模式下，[assets] 绑定为 ASSETS，fetch handler 拦截 /api/* 后其余透传
 */

// ---------- frontmatter 工具 ----------
const SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/

function assertSlug(slug) {
  if (!SLUG_RE.test(slug || '')) {
    throw new Error('文件名只允许字母、数字、下划线和短横线')
  }
  return slug
}

function parseMeta(raw) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw)
  const meta = {}
  if (!match) return meta

  for (const line of match[1].split(/\r?\n/)) {
    const index = line.indexOf(':')
    if (index === -1) continue
    const key = line.slice(0, index).trim()
    const value = line.slice(index + 1).trim()
    if (!key) continue

    if (/^\[.*\]$/.test(value)) {
      meta[key] = value
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean)
    } else {
      meta[key] = value.replace(/^["']|["']$/g, '')
    }
  }
  return meta
}

function stripFrontmatter(raw) {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
}

function fmValue(value) {
  const text = String(value ?? '').replace(/\r?\n/g, ' ').trim()
  return !text || /[:#\[\]{}",']/.test(text) ? `"${text.replace(/"/g, "'")}"` : text
}

function buildFile({ title, date, tags, summary, content }) {
  const tagList = (Array.isArray(tags) ? tags : String(tags || '').split(','))
    .map((tag) => String(tag).replace(/[,[\]"]/g, '').trim())
    .filter(Boolean)

  return [
    '---',
    `title: ${fmValue(title)}`,
    `date: ${fmValue(date)}`,
    `tags: [${tagList.join(', ')}]`,
    `summary: ${fmValue(summary)}`,
    '---',
    '',
    String(content || '').replace(/\r\n/g, '\n').trimEnd(),
    ''
  ].join('\n')
}

// ---------- GitHub API ----------
const GITHUB_API = 'https://api.github.com'

function getConfig(env) {
  if (!env.GITHUB_REPO) throw new Error('未配置 GITHUB_REPO 环境变量')
  if (!env.GITHUB_TOKEN) throw new Error('未配置 GITHUB_TOKEN 环境变量')

  return {
    repo: env.GITHUB_REPO,
    token: env.GITHUB_TOKEN,
    branch: env.GITHUB_BRANCH || 'main',
    dir: (env.POSTS_DIR || 'src/posts').replace(/^\/|\/$/g, '')
  }
}

async function gh(env, apiPath, init = {}) {
  const { repo, token } = getConfig(env)
  const res = await fetch(`${GITHUB_API}/repos/${repo}${apiPath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'dev-blog-admin',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {})
    }
  })

  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }

  if (!res.ok) {
    let message = data?.message || `GitHub 请求失败（${res.status}）`
    if (res.status === 401 || res.status === 403) {
      message = `GitHub 鉴权失败：${message}，请检查 GITHUB_TOKEN 的 Contents 读写权限`
    }

    const error = new Error(message)
    error.status = res.status === 404 ? 404 : 502
    throw error
  }
  return data
}

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })
  return btoa(binary)
}

function decodeBase64(base64) {
  const binary = atob((base64 || '').replace(/\s/g, ''))
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

async function readFile(env, slug) {
  const { dir, branch } = getConfig(env)
  const data = await gh(env, `/contents/${dir}/${slug}.md?ref=${encodeURIComponent(branch)}`)
  return { raw: decodeBase64(data.content), sha: data.sha }
}

async function fileSha(env, slug) {
  try {
    return (await readFile(env, slug)).sha
  } catch (error) {
    if (error.status === 404) return null
    throw error
  }
}

async function listPosts(env) {
  const { dir, branch } = getConfig(env)
  const entries = await gh(env, `/contents/${dir}?ref=${encodeURIComponent(branch)}`)
  if (!Array.isArray(entries)) throw new Error(`仓库中找不到 ${dir} 目录`)

  const posts = []
  for (const entry of entries) {
    if (entry.type !== 'file' || !entry.name.endsWith('.md')) continue
    const slug = entry.name.replace(/\.md$/, '')

    try {
      const { raw } = await readFile(env, slug)
      const meta = parseMeta(raw)
      posts.push({
        slug,
        title: meta.title || slug,
        date: meta.date || '',
        tags: meta.tags || [],
        summary: meta.summary || ''
      })
    } catch {
      posts.push({ slug, title: slug, date: '', tags: [], summary: '' })
    }
  }

  return posts.sort((a, b) => (a.date < b.date ? 1 : -1))
}

async function readPost(env, slug) {
  assertSlug(slug)
  const { raw } = await readFile(env, slug)
  return { ...parseMeta(raw), slug, content: stripFrontmatter(raw) }
}

async function writePost(env, payload, currentSlug) {
  const { dir, branch } = getConfig(env)
  const slug = assertSlug(payload.slug)

  const body = {
    message: currentSlug ? `更新文章：${slug}.md` : `新增文章：${slug}.md`,
    content: encodeBase64(buildFile(payload)),
    branch
  }

  const existingSha = await fileSha(env, slug)
  if (existingSha) body.sha = existingSha

  await gh(env, `/contents/${dir}/${slug}.md`, {
    method: 'PUT',
    body: JSON.stringify(body)
  })

  // 改名时先写新文件、成功后再删旧文件，避免中途失败导致内容丢失
  if (currentSlug && currentSlug !== slug) {
    await deleteFile(env, currentSlug, `重命名文章：${currentSlug}.md → ${slug}.md`)
  }

  return { slug }
}

async function removePost(env, slug) {
  assertSlug(slug)
  await deleteFile(env, slug, `删除文章：${slug}.md`)
}

async function deleteFile(env, slug, message) {
  const { dir, branch } = getConfig(env)
  const sha = await fileSha(env, slug)
  if (!sha) return

  await gh(env, `/contents/${dir}/${slug}.md`, {
    method: 'DELETE',
    body: JSON.stringify({ message, sha, branch })
  })
}

// ---------- 响应工具 ----------
function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  })
}

function errorResponse(error) {
  const status = error.status === 401 ? 401 : error.status === 404 ? 404 : 400
  return json(status, { message: error.message })
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

function assertAuthorized(request, env) {
  if (!env.ADMIN_PASSWORD) {
    throw new Error('服务端未配置 ADMIN_PASSWORD 环境变量')
  }

  const given = request.headers.get('X-Admin-Password') || ''
  if (!timingSafeEqual(given, env.ADMIN_PASSWORD)) {
    const error = new Error('密码错误')
    error.status = 401
    throw error
  }
}

// ---------- 路由 ----------
const API_PREFIX = '/api/posts'

function matchRoute(pathname) {
  // /api/posts/:slug
  const slugMatch = new RegExp(`^${API_PREFIX.replace(/\//g, '\\/')}\\/([^/]+)\\/?$`).exec(pathname)
  if (slugMatch) return { action: 'slug', slug: slugMatch[1] }

  if (pathname === API_PREFIX || pathname === `${API_PREFIX}/`) {
    return { action: 'list' }
  }

  return null
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const route = matchRoute(url.pathname)

    // 非 API 路由 → 透传给静态资源
    if (!route) return env.ASSETS.fetch(request)

    const method = request.method.toUpperCase()

    // 只有写操作才校验密码（读列表、读详情对主界面公开）
    if (['POST', 'PUT', 'DELETE'].includes(method)) {
      try {
        assertAuthorized(request, env)
      } catch (error) {
        return errorResponse(error)
      }
    }

    try {
      if (route.action === 'list') {
        if (method === 'GET') return json(200, { posts: await listPosts(env) })
        if (method === 'POST') {
          const payload = await request.json()
          assertSlug(payload.slug)
          return json(200, { post: await writePost(env, payload) })
        }
      }

      if (route.action === 'slug') {
        if (method === 'GET') return json(200, { post: await readPost(env, route.slug) })
        if (method === 'PUT') {
          const payload = await request.json()
          return json(200, { post: await writePost(env, payload, route.slug) })
        }
        if (method === 'DELETE') {
          await removePost(env, route.slug)
          return json(200, { ok: true })
        }
      }

      return json(405, { message: `不支持 ${method} ${url.pathname}` })
    } catch (error) {
      return errorResponse(error)
    }
  }
}
