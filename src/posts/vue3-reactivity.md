---
title: Vue 3 响应式原理：从 Proxy 到依赖收集
date: 2026-11-28
tags: [Vue, 前端, 源码]
summary: 拆解 Vue 3 的响应式系统：Proxy 拦截、effect 与依赖桶、调度器，以及为什么它比 Vue 2 的 defineProperty 更适合现代前端。
---

## 为什么 Vue 2 必须换掉 defineProperty

Vue 2 用 `Object.defineProperty` 递归地把每个属性改写成 getter/setter。这件事在 2016 年很聪明，但留下了三个硬伤：

- **无法监听新增/删除属性**，所以需要 `Vue.set` / `Vue.delete` 这种补丁 API；
- **无法监听数组下标与 length**，只能重写 7 个数组方法；
- **初始化时全量递归**，一个深层大对象即使从未被访问，也要付出遍历成本。

Vue 3 换成了 `Proxy`，本质上是把「修改对象的结构」换成了「在外层加一个可拦截的门」。对象本身不再被污染，新增属性、数组下标统统能被捕获。

```js
const raw = { count: 0 }
const state = new Proxy(raw, {
  get(target, key, receiver) {
    track(target, key) // 访问时收集依赖
    return Reflect.get(target, key, receiver)
  },
  set(target, key, value, receiver) {
    const result = Reflect.set(target, key, value, receiver)
    trigger(target, key) // 修改时派发更新
    return result
  }
})
```

## effect：最小的响应式单元

响应式系统的核心只有一句话：**把「读」时收集到的函数，在「写」时重新执行一次**。

```js
let activeEffect = null

function effect(fn) {
  const wrapped = () => {
    activeEffect = wrapped
    try {
      return fn()
    } finally {
      activeEffect = null
    }
  }
  wrapped()
  return wrapped
}
```

`activeEffect` 是一个全局游标，指向「当前正在执行的副作用函数」。`track` 读它、把它存进依赖桶；`trigger` 从依赖桶里取出来执行。

## 依赖桶的三层结构

很多同学背过 `targetMap -> depsMap -> dep`，但要理解它为什么是三层：

| 层级 | 类型 | 作用 |
| --- | --- | --- |
| targetMap | WeakMap | 以原始对象为 key，避免内存泄漏 |
| depsMap | Map | 以属性名为 key，区分同一个对象的不同属性 |
| dep | Set | 存放依赖该属性的 effect，天然去重 |

```js
const targetMap = new WeakMap()

function track(target, key) {
  if (!activeEffect) return
  let depsMap = targetMap.get(target)
  if (!depsMap) targetMap.set(target, (depsMap = new Map()))

  let dep = depsMap.get(key)
  if (!dep) depsMap.set(key, (dep = new Set()))

  dep.add(activeEffect)
  activeEffect.deps.push(dep) // 反向记录，便于清理
}
```

> 用 `WeakMap` 而不是 `Map`，是让 target 在没有其他引用时能被 GC 回收。这是框架层面对内存的克制。

## 为什么需要调度器

如果 `trigger` 直接同步执行 effect，同一个 tick 内修改三次 `count`，就会渲染三次。Vue 3 在 `trigger` 之后把 job 推进队列，用微任务批量刷新：

```js
const queue = new Set()
let isFlushing = false

function queueJob(job) {
  queue.add(job)
  if (!isFlushing) {
    isFlushing = true
    Promise.resolve().then(flushJobs)
  }
}

function flushJobs() {
  try {
    queue.forEach((job) => job())
  } finally {
    queue.clear()
    isFlushing = false
  }
}
```

这也解释了一个常见现象：在 `nextTick` 之前读取 DOM，拿到的还是旧值。

## ref 与 reactive 的分工

- `reactive` 只能接收对象，返回 Proxy；
- `ref` 用一个 `{ value }` 的包装对象兜住原始值，内部通过 `Reflect` 访问 `value` 属性来触发依赖收集；
- 模板里自动解包 `.value` 是编译期行为，不是运行时魔法。

```js
function ref(value) {
  return {
    get value() {
      track(this, 'value')
      return value
    },
    set value(next) {
      if (Object.is(next, value)) return
      value = next
      trigger(this, 'value')
    }
  }
}
```

## 一个容易踩的坑

把 `reactive` 对象整个替换掉会丢失响应性：

```js
let state = reactive({ list: [] })
// 错误：外层变量指向了新对象，模板里拿到的还是旧 Proxy
state = reactive({ list: [1, 2, 3] })
```

正确做法是只修改内部属性，或者用 `ref` 包裹整个对象。

## 小结

响应式系统的复杂度不在 Proxy，而在**边界处理**：嵌套对象的懒代理、数组的 length、effect 的嵌套与清理、调度器的批次合并。理解这套「读收集、写派发」的模型后，很多看似玄学的问题——比如为什么解构会丢响应性——都能顺着链路推出来。
