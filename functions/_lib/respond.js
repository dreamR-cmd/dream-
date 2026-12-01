export function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  })
}

export function errorResponse(error) {
  const status = error.status === 401 ? 401 : error.status === 404 ? 404 : 400
  return json(status, { message: error.message })
}

// 定长比较，避免通过响应时间推测密码
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/**
 * 后台写入接口的密码校验：密码来自环境变量 ADMIN_PASSWORD
 * 未配置时直接拒绝，避免误部署成完全公开
 */
export function assertAuthorized(request, env) {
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
