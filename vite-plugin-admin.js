import fs from 'node:fs/promises'
import path from 'node:path'

const POSTS_DIR = 'src/posts'
const API_PREFIX = '/__admin__/posts'
const SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/

/**
 * 本地写作后台：只在 dev server 下挂载，构建产物中不存在任何写入能力
 */
export function adminApi() {
  let root = process.cwd()

  const postsDir = () => path.resolve(root, POSTS_DIR)

  const send = (res, status, data) => {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify(data))
  }

  const readBody = (req) =>
    new Promise((resolve, reject) => {
      let raw = ''
      req.on('data', (chunk) => {
        raw += chunk
        if (raw.length > 4 * 1024 * 1024) {
          req.destroy()
          reject(new Error('内容过大'))
        }
      })
      req.on('end', () => {
        try {
          resolve(raw ? JSON.parse(raw) : {})
        } catch {
          reject(new Error('请求体不是合法 JSON'))
        }
      })
      req.on('error', reject)
    })

  const parseMeta = (raw) => {
    const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw)
    const meta = {}
    if (!match) return meta

    for (const line of match[1].split(/\r?\n/)) {
      const index = line.indexOf(':')
      if (index === -1) continue
      const key = line.slice(0, index).trim()
      const value = line.slice(index + 1).trim()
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

  // frontmatter 值统一处理：去掉换行，含特殊字符时用双引号包裹
  const fmValue = (value) => {
    const text = String(value ?? '').replace(/\r?\n/g, ' ').trim()
    return !text || /[:#\[\]{}",']/.test(text) ? `"${text.replace(/"/g, "'")}"` : text
  }

  const buildFile = ({ title, date, tags, summary, content }) => {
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

  const ensureSlug = (slug) => {
    if (!SLUG_RE.test(slug || '')) {
      throw new Error('文件名只允许字母、数字、下划线和短横线')
    }
    return slug
  }

  async function listPosts() {
    const files = await fs.readdir(postsDir())
    const posts = []

    for (const file of files) {
      if (!file.endsWith('.md')) continue
      const raw = await fs.readFile(path.join(postsDir(), file), 'utf8')
      const meta = parseMeta(raw)
      posts.push({
        slug: file.replace(/\.md$/, ''),
        title: meta.title || file,
        date: meta.date || '',
        tags: meta.tags || [],
        summary: meta.summary || ''
      })
    }

    return posts.sort((a, b) => (a.date < b.date ? 1 : -1))
  }

  async function readPost(slug) {
    ensureSlug(slug)
    const file = path.join(postsDir(), `${slug}.md`)
    const raw = await fs.readFile(file, 'utf8')
    const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
    return { ...parseMeta(raw), slug, content: body }
  }

  async function writePost(payload, currentSlug) {
    const slug = ensureSlug(payload.slug)
    const dir = postsDir()
    await fs.mkdir(dir, { recursive: true })

    if (currentSlug && currentSlug !== slug) {
      const from = path.join(dir, `${currentSlug}.md`)
      await fs.unlink(from).catch(() => {})
    }

    await fs.writeFile(path.join(dir, `${slug}.md`), buildFile(payload), 'utf8')
    return { slug }
  }

  async function removePost(slug) {
    ensureSlug(slug)
    await fs.unlink(path.join(postsDir(), `${slug}.md`))
  }

  return {
    name: 'blog-admin-api',
    apply: 'serve',
    configResolved(config) {
      root = config.root
    },
    configureServer(server) {
      server.middlewares.use(API_PREFIX, async (req, res) => {
        const slug = decodeURIComponent((req.url || '').split('?')[0].replace(/^\//, ''))

        try {
          if (req.method === 'GET' && !slug) {
            return send(res, 200, { posts: await listPosts() })
          }
          if (req.method === 'GET' && slug) {
            return send(res, 200, { post: await readPost(slug) })
          }
          if (req.method === 'POST' && !slug) {
            const body = await readBody(req)
            return send(res, 200, { post: await writePost(body) })
          }
          if (req.method === 'PUT' && slug) {
            const body = await readBody(req)
            return send(res, 200, { post: await writePost(body, slug) })
          }
          if (req.method === 'DELETE' && slug) {
            await removePost(slug)
            return send(res, 200, { ok: true })
          }
          return send(res, 405, { message: '不支持的请求方法' })
        } catch (error) {
          const notFound = error.code === 'ENOENT'
          return send(res, notFound ? 404 : 400, {
            message: notFound ? '文章不存在' : error.message
          })
        }
      })
    }
  }
}
