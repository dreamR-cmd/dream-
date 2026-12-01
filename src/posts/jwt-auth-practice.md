---
title: JWT 认证的三个坑：无感刷新、注销与并发续期
date: 2026-10-28
tags: [Java, 后端, 安全, Spring Boot]
summary: JWT 无状态很方便，但业务一旦要求「立即下线」和「刷新不打断用户」，问题就来了。记录一套双 Token 方案和它的边界。
---

## 无状态的代价

JWT 把状态塞进了 token 本身，服务端不保存任何东西。好处是水平扩展零成本，坏处也很直接：

- 签发出去就收不回来，**无法主动注销**；
- 过期时间只能一刀切，**短了体验差，长了不安全**。

工程上的折中方案是双 Token：`accessToken` 短期有效（15 分钟），`refreshToken` 长期有效（7 天）且可以做服务端管理。

## 双 Token 的签发

```java
public TokenPair issue(Long userId) {
    String access = Jwts.builder()
            .setSubject(String.valueOf(userId))
            .claim("type", "access")
            .setIssuedAt(new Date())
            .setExpiration(new Date(System.currentTimeMillis() + 15 * 60_000))
            .signWith(secretKey, SignatureAlgorithm.HS256)
            .compact();

    String refreshId = UUID.randomUUID().toString();
    // refreshToken 只在 Redis 里存一份，可主动失效
    redisTemplate.opsForValue().set(
            "refresh:" + refreshId,
            String.valueOf(userId),
            Duration.ofDays(7)
    );

    return new TokenPair(access, refreshId);
}
```

关键设计：**refreshToken 是有状态的**。它不需要携带用户信息，只是 Redis 里一个可被删除的键。注销时删掉这个键，refresh 立刻失效。

## 坑一：刷新时把用户踢下线

前端最常见的错误实现是「收到 401 就跳登录页」。accessToken 15 分钟过期，用户正在写文章时突然被踢出去，体验极差。

正确做法是拦截器里判断：如果是 token 过期而非非法，就走静默刷新。

```js
let refreshing = null

axios.interceptors.response.use(
  (res) => res,
  async (error) => {
    const { config, response } = error
    if (response?.status !== 401 || config._retry) {
      return Promise.reject(error)
    }
    config._retry = true

    // 并发请求共用同一次刷新，避免刷新接口被瞬间打爆
    refreshing = refreshing || refreshToken()
    try {
      const token = await refreshing
      config.headers.Authorization = `Bearer ${token}`
      return axios(config)
    } finally {
      refreshing = null
    }
  }
)
```

`refreshing` 变量是这段代码的核心。页面初始化时往往并行发出五六个请求，如果每个都触发刷新，服务端会收到五次刷新请求，而 refreshToken 如果是一次性的，后四次都会失败并导致登出。

## 坑二：refreshToken 要不要一次性

一次性 refreshToken（用过即换新）安全性更好，能检测重放；但必须配合「宽限期」，否则并发刷新会互相踩踏。

```java
public TokenPair refresh(String refreshId) {
    String key = "refresh:" + refreshId;
    // 先读，不立刻删
    String userId = redisTemplate.opsForValue().get(key);
    if (userId == null) {
        throw new BizException("登录已失效，请重新登录");
    }

    // 标记为已使用，但保留 30 秒宽限
    Boolean firstUse = redisTemplate.opsForValue()
            .setIfAbsent(key + ":used", userId, Duration.ofSeconds(30));

    if (Boolean.TRUE.equals(firstUse)) {
        // 首次使用：签发新的双 Token
        redisTemplate.delete(key);
        return issue(Long.valueOf(userId));
    }
    // 宽限期内重复使用：返回同一个已换发的令牌（可由缓存提供）
    return tokenCache.get(refreshId);
}
```

实际项目如果不想做得这么复杂，退一步：refreshToken 允许多次使用，靠 Redis 的过期时间和注销键来兜底，安全性略降但实现简单。**关键是团队要明确选择哪一种，而不是含糊地都实现一半。**

## 坑三：注销不等于退出

删掉 Redis 里的 refreshToken 只解决了「不能续期」，但手里还在有效期内的 accessToken 依然能访问接口。

彻底方案是维护一张短期黑名单：

```java
// 注销时把当前 accessToken 的 jti 放进黑名单，TTL = 剩余有效期
public void logout(String accessToken, String refreshId) {
    Claims claims = parse(accessToken);
    long ttl = claims.getExpiration().getTime() - System.currentTimeMillis();
    if (ttl > 0) {
        redisTemplate.opsForValue()
                .set("blacklist:" + claims.getId(), "1", Duration.ofMillis(ttl));
    }
    redisTemplate.delete("refresh:" + refreshId);
}
```

鉴权过滤器加一次黑名单判断即可，成本是一次 Redis 查询——这也意味着系统不再是「纯无状态」，得接受这个事实。

## accessToken 里该放什么

| 字段 | 建议 | 原因 |
| --- | --- | --- |
| userId | 必放 | 服务端识别用户 |
| 角色 | 可放 | 减少一次查询，但权限变更会有延迟 |
| 手机号/邮箱 | 不放 | 属于 PII，JWT 是明文 Base64 |
| 权限列表 | 慎放 | token 会变得很长，且难以即时撤销 |

> 永远记住：JWT 的 payload 只是 Base64 编码，不是加密。任何拿到 token 的人都能解出里面的内容。

## 存储位置

- `localStorage`：简单，但 XSS 可以直接读取；
- `httpOnly Cookie`：XSS 拿不到，但要处理 CSRF 和跨域 SameSite；
- 内存变量：最安全，但刷新页面即丢失。

前后端同域部署时，推荐 `httpOnly + Secure + SameSite=Lax` 的 Cookie 存 refreshToken，accessToken 放内存。这个组合在安全性和体验之间最平衡。

## 小结

JWT 本身很简单，复杂的是围绕它的工程问题：并发刷新、主动注销、令牌轮换。方案没有绝对的对错，但必须和业务的安全等级、团队维护成本对齐。如果只需要简单的登录态、也没有分布式需求，传统的 Session 未必就比 JWT 差。
