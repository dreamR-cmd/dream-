---
title: MySQL 索引失效的 7 种场景与 EXPLAIN 实战
date: 2026-11-12
tags: [MySQL, 数据库, 后端]
summary: 把线上真实遇到过的索引失效案例整理成清单，配合 EXPLAIN 逐条验证，并给出改写方案。
---

## 先会看 EXPLAIN

判断索引是否生效，最可靠的方式永远是 `EXPLAIN`。重点关注三列：

| 列 | 关注点 |
| --- | --- |
| type | `ALL` 代表全表扫描，`ref/range/index` 才走索引 |
| key | 实际使用的索引，为 NULL 说明没用到 |
| rows | 预估扫描行数，越小越好 |

```sql
EXPLAIN SELECT id, name FROM user WHERE phone = '13800000000';
```

## 场景一：对索引列使用函数

```sql
-- 失效：索引列被函数包裹
SELECT * FROM orders WHERE DATE(create_time) = '2026-11-01';

-- 改写：变成范围查询
SELECT * FROM orders
WHERE create_time >= '2026-11-01 00:00:00'
  AND create_time <  '2026-11-02 00:00:00';
```

B+ 树排序的是列的原始值，一旦套上函数，就没法再用树的有序性定位。

## 场景二：隐式类型转换

这是最隐蔽的一种。`phone` 是 `varchar`，却传了数字：

```sql
-- 失效：等价于 CAST(phone AS SIGNED) = 13800000000
SELECT * FROM user WHERE phone = 13800000000;
```

MySQL 会把字符串列转成数字再比较，相当于对列做了函数运算。反过来，`int` 列传字符串通常不会失效，但仍有额外开销，统一类型最保险。

## 场景三：左模糊与前模糊

```sql
SELECT * FROM article WHERE title LIKE '%Vue%';   -- 失效
SELECT * FROM article WHERE title LIKE 'Vue%';    -- 有效
```

需要前缀模糊搜索时，正解是走全文索引或 Elasticsearch，而不是给 `LIKE` 加索引。

## 场景四：OR 两侧有一侧无索引

```sql
-- user.name 有索引，user.status 无索引
SELECT * FROM user WHERE name = 'Tom' OR status = 1;
```

优化器会认为「无论如何都要全表扫，不如直接扫」，于是放弃索引。改写方式有两种：给 `status` 也建索引，或者改写成 `UNION`。

## 场景五：违反最左前缀

联合索引 `idx_a_b_c (a, b, c)`：

```sql
SELECT * FROM t WHERE b = 1;            -- 失效
SELECT * FROM t WHERE a = 1 AND c = 2;  -- a 有效，c 退化为过滤
```

注意：`a = 1 AND c = 2` 并不是完全失效，`key` 会显示用了索引，但 `c` 只参与索引条件下推（`Extra: Using index condition`），不减少扫描范围。

## 场景六：范围查询后的列用不上

```sql
-- idx_age_name (age, name)
SELECT * FROM user WHERE age > 20 AND name = 'Tom';
```

`age` 是范围条件，后面的 `name` 无法继续利用索引排序。若 `name` 查询频率高，可以考虑把 `name` 放到联合索引前面。

## 场景七：选择性太低

如果某一列只有几个取值（比如 `gender`），优化器会算一笔账：回表成本 > 全表扫描成本，于是主动放弃索引。

```sql
-- 加索引也没用，优化器可能仍选择全表扫
SELECT * FROM user WHERE gender = 1;
```

这类查询应尽量带上高选择性条件，或使用覆盖索引。

> 判断标准：区分度 = `COUNT(DISTINCT col) / COUNT(*)`，低于 0.1 基本不值得单独建索引。

## 一个真实优化案例

原 SQL 扫描 47 万行，耗时 1.2s：

```sql
SELECT id, title, create_time FROM article
WHERE status = 1 AND author_id = 10086
ORDER BY create_time DESC LIMIT 20;
```

执行计划显示 `type: ALL`。建立联合索引后：

```sql
CREATE INDEX idx_author_status_time ON article (author_id, status, create_time);
```

`type` 变为 `ref`，`rows` 从 47 万降到 63，耗时 3ms。顺序的原则是：**等值条件在前，范围/排序条件在后**。

## 关于索引的三条经验

1. 索引不是越多越好，每个索引都会拖慢写入并占用空间；
2. 联合索引设计要先看查询模式，而不是先建表后补索引；
3. `EXPLAIN` 的 `rows` 是估算值，极端情况下要用 `EXPLAIN ANALYZE`（8.0.18+）看真实执行耗时。

## 小结

索引失效本质只有一句话：**只要让优化器无法利用 B+ 树的有序性，索引就白建了**。函数、类型转换、前模糊、最左前缀，都是这句话的不同表现形式。
