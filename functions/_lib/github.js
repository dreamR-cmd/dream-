import { assertSlug, buildFile, parseMeta, stripFrontmatter } from '../../shared/post-format.js'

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
      // 与后台密码的 401 区分开，避免前端误判成密码错误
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

export async function listPosts(env) {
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

export async function readPost(env, slug) {
  assertSlug(slug)
  const { raw } = await readFile(env, slug)
  return { ...parseMeta(raw), slug, content: stripFrontmatter(raw) }
}

export async function writePost(env, payload, currentSlug) {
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

export async function removePost(env, slug) {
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
