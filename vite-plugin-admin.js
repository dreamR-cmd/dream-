import fs from 'node:fs/promises'
import path from 'node:path'
import { assertSlug, buildFile, parseMeta, stripFrontmatter } from './shared/post-format.js'

const POSTS_DIR = 'src/posts'
const API_PREFIX = '/__admin__/posts'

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
    assertSlug(slug)
    const file = path.join(postsDir(), `${slug}.md`)
    const raw = await fs.readFile(file, 'utf8')
    return { ...parseMeta(raw), slug, content: stripFrontmatter(raw) }
  }

  async function writePost(payload, currentSlug) {
    const slug = assertSlug(payload.slug)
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
    assertSlug(slug)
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
