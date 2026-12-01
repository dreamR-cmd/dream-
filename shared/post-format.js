/**
 * 文章文件的 frontmatter 解析/序列化
 * 同时被 Vite 开发插件（Node）和 Pages Functions（Workers）复用
 */

export const SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/

export function assertSlug(slug) {
  if (!SLUG_RE.test(slug || '')) {
    throw new Error('文件名只允许字母、数字、下划线和短横线')
  }
  return slug
}

export function parseMeta(raw) {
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

export function stripFrontmatter(raw) {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
}

// 去掉换行；含特殊字符时用双引号包裹，内部双引号换成单引号
function fmValue(value) {
  const text = String(value ?? '').replace(/\r?\n/g, ' ').trim()
  return !text || /[:#\[\]{}",']/.test(text) ? `"${text.replace(/"/g, "'")}"` : text
}

export function buildFile({ title, date, tags, summary, content }) {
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
