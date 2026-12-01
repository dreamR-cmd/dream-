---
title: Spring Boot 多级缓存实践：Caffeine + Redis
date: 2026-11-20
tags: [Java, Spring Boot, Redis, 后端]
summary: 从一次接口 P99 抖动出发，记录如何用 Caffeine 本地缓存 + Redis 分布式缓存搭出两级缓存，以及缓存一致性、击穿、雪崩的具体处理方式。
---

## 问题从监控开始

一个商品详情接口，QPS 约 3000，QPS 曲线平稳，但 P99 偶尔飙到 800ms。排查后发现两个原因：

1. 每次请求都打 Redis，单次 1~2ms，但网络抖动时会被放大；
2. 热点商品过期瞬间，几百个请求同时回源 MySQL。

结论是：**需要把最热的那 1% 数据放到离应用最近的地方**。

## 两级缓存的职责划分

| 层级 | 介质 | 命中耗时 | 作用 |
| --- | --- | --- | --- |
| L1 | Caffeine（堆内） | ~100ns | 挡住绝大部分热点读 |
| L2 | Redis | ~1ms | 跨实例共享，防止各节点重复回源 |
| DB | MySQL | ~10ms | 最终数据源 |

L1 不做跨节点同步，因此必须接受「短时间内不同实例看到的版本可能不同」。这个代价换来了数量级的延迟下降。

## 引入依赖与基础配置

```xml
<dependency>
  <groupId>com.github.ben-manes.caffeine</groupId>
  <artifactId>caffeine</artifactId>
</dependency>
<dependency>
  <groupId>org.springframework.boot</groupId>
  <artifactId>spring-boot-starter-data-redis</artifactId>
</dependency>
```

```java
@Configuration
public class CacheConfig {

    @Bean
    public Cache<String, Object> localCache() {
        return Caffeine.newBuilder()
                .maximumSize(10_000)
                .expireAfterWrite(Duration.ofMinutes(5))
                .recordStats()
                .build();
    }
}
```

`maximumSize` 必须设置。堆内缓存没有上限，等于把 OOM 写在了日历上。

## 读路径：先 L1，再 L2，最后回源

```java
public ProductVO getProduct(Long id) {
    String key = "product:" + id;

    // 1. L1
    Object cached = localCache.getIfPresent(key);
    if (cached != null) {
        return (ProductVO) cached;
    }

    // 2. L2
    String json = redisTemplate.opsForValue().get(key);
    if (json != null) {
        ProductVO vo = JSON.parseObject(json, ProductVO.class);
        localCache.put(key, vo);
        return vo;
    }

    // 3. 回源，加分布式锁防击穿
    ProductVO vo = loadWithLock(key, id);
    return vo;
}
```

## 防击穿：锁 + 二次检查

热点 key 过期时，如果所有请求都去查库，数据库会瞬间被压垮。这里用 `setIfAbsent` 抢锁，抢不到的线程短暂等待后重试：

```java
private ProductVO loadWithLock(String key, Long id) {
    Boolean locked = redisTemplate.opsForValue()
            .setIfAbsent(key + ":lock", "1", Duration.ofSeconds(10));

    if (Boolean.TRUE.equals(locked)) {
        try {
            ProductPO po = productMapper.selectById(id);
            if (po == null) {
                // 空值缓存，防止恶意 id 穿透
                redisTemplate.opsForValue().set(key, "", Duration.ofMinutes(2));
                return null;
            }
            ProductVO vo = toVO(po);
            redisTemplate.opsForValue().set(key, JSON.toJSONString(vo), Duration.ofMinutes(30));
            localCache.put(key, vo);
            return vo;
        } finally {
            redisTemplate.delete(key + ":lock");
        }
    }

    sleep(50);
    return getProduct(id); // 重试走缓存
}
```

> 空值缓存务必设置**较短**的过期时间，否则数据补齐后会长时间读不到。

## 防雪崩：给过期时间加随机抖动

```java
long ttl = 30 * 60 + ThreadLocalRandom.current().nextInt(0, 300);
redisTemplate.opsForValue().set(key, json, Duration.ofSeconds(ttl));
```

如果一千个 key 同时写入、同样的 TTL，就会在三十年后（准确说是三十分钟后）同时失效，形成一次人造雪崩。

## 一致性：先更新库，再删缓存

更新流程遵循 Cache Aside：

```java
@Transactional
public void updateProduct(ProductDTO dto) {
    productMapper.updateById(dto);
    String key = "product:" + dto.getId();

    // 1. 删 L2
    redisTemplate.delete(key);

    // 2. 通过广播让各节点清理 L1
    redisTemplate.convertAndSend("cache:evict", key);
}
```

L1 的清理用 Redis 发布订阅实现，弱一致性但足够：

```java
@Component
public class CacheEvictListener implements MessageListener {
    @Override
    public void onMessage(Message message, byte[] pattern) {
        String key = new String(message.getBody());
        localCache.invalidate(key);
    }
}
```

即使广播消息丢失，L1 也有 5 分钟的 `expireAfterWrite` 兜底，最终一致。

## 上线后的效果

| 指标 | 改造前 | 改造后 |
| --- | --- | --- |
| P99 延迟 | 800ms | 120ms |
| Redis QPS | 3000 | 400 |
| MySQL 峰值 QPS | 900 | 40 |

L1 命中率稳定在 92% 左右，剩下 8% 里有 7 个点命中 L2，只有不到 1% 打到数据库。

## 什么时候不该用两级缓存

多级缓存不是免费的午餐。如果你的场景满足以下任意一条，建议先别上：

- 数据一致性要求强（如库存扣减、账务流水）；
- 实例数量少、QPS 不高，Redis 本身就够快；
- 缓存内容很大，堆内存压力会比收益更明显。

## 小结

多级缓存真正要设计的不是「怎么缓存」，而是「容忍多大的不一致」。把失效策略、锁粒度、抖动参数写进代码之前，先想清楚业务能接受的窗口期，比堆技术方案更重要。
