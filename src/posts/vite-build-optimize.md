---
title: Vite 生产构建优化清单
date: 2026-10-15
tags: [前端, Vite, 工程化]
summary: 一份可直接照做的 Vite 构建优化清单：产物拆分、按需加载、依赖预构建、图片压缩与构建分析，附优化前后的体积对比。
---

## 先量化，再优化

优化前先拿到基线数据，否则无法判断改动是否有效：

```bash
npm run build
# 或者用可视化分析
npx vite-bundle-visualizer
```

一个典型的 Vue 项目，未优化时的产物往往是「一个 1.2MB 的 index.js」，所有页面、所有第三方库全塞在一起。

## 一、路由级懒加载

这是收益最大、成本最低的一项。把同步导入改成动态导入，Vite 会自动拆包：

```js
const routes = [
  { path: '/', component: () => import('@/views/HomeView.vue') },
  { path: '/post/:slug', component: () => import('@/views/PostView.vue') },
  { path: '/about', component: () => import('@/views/AboutView.vue') }
]
```

注意首页如果本身很小，可以保留同步导入，避免多一次请求往返。

## 二、手动拆分 vendor

默认策略把所有 node_modules 打成一个 chunk，导致「改了一行业务代码，用户要重新下载整个 vendor」。手动拆分：

```js
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vue: ['vue', 'vue-router', 'pinia'],
          markdown: ['markdown-it', 'highlight.js']
        }
      }
    }
  }
})
```

原则是：**更新频率接近的包放在一起**。框架版本一年升一次，业务库可能每周变，硬拆太细反而增加请求数。

## 三、按需引入 UI 组件库

Element Plus 全量引入约 900KB，按需引入后：

```js
// vite.config.js
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

export default defineConfig({
  plugins: [
    Components({ resolvers: [ElementPlusResolver()] })
  ]
})
```

模板里直接写 `<el-button>` 即可，插件会自动补上样式导入。

## 四、构建配置的几个开关

```js
build: {
  target: 'es2019',        // 现代浏览器，避免过多语法降级
  cssCodeSplit: true,      // 按异步 chunk 拆分 CSS
  sourcemap: false,        // 生产不输出，减小体积也避免源码泄露
  minify: 'esbuild',       // 比 terser 快很多，压缩率接近
  chunkSizeWarningLimit: 600
}
```

`target` 别盲目设成 `es5`，那会让产物膨胀 30% 以上，而如今需要 es5 的用户占比已经很低。

## 五、gzip / brotli 预压缩

在构建时就生成压缩文件，Nginx 直接返回，省掉实时压缩的 CPU：

```bash
npm i -D vite-plugin-compression
```

```js
import compression from 'vite-plugin-compression'

plugins: [
  compression({ algorithm: 'gzip', threshold: 1024 }),
  compression({ algorithm: 'brotliCompress', ext: '.br', threshold: 1024 })
]
```

```nginx
gzip_static on;
brotli_static on;
```

## 六、图片与字体

- 大图转 WebP，`<picture>` 做降级；
- 图标用 SVG 雪碧图或按需引入，不要引整包 iconfont；
- 字体用 `font-display: swap` + `preload`，中文站点建议直接使用系统字体栈。

## 七、别忽略的运行时优化

构建优化只能改善「下载」和「解析」，还有一半成本在运行时：

```js
// 长列表虚拟滚动，避免一次渲染上千 DOM
import { useVirtualList } from '@vueuse/core'

// 重型组件延迟挂载
const Chart = defineAsyncComponent(() => import('@/components/HeavyChart.vue'))
```

## 优化前后对比

| 指标 | 优化前 | 优化后 |
| --- | --- | --- |
| 首屏 JS | 1.24 MB | 218 KB |
| 首屏 CSS | 186 KB | 42 KB |
| 首屏请求数 | 1 | 4 |
| Lighthouse 性能分 | 61 | 94 |

体积下降主要来自按需引入和 vendor 拆分，分数提升则更多受益于首屏只加载必要 chunk。

## 一个反直觉的经验

拆得太碎会适得其反。曾经把 vendor 拆成 8 个 chunk，结果在 HTTP/1.1 环境下首屏请求排队，LCP 反而变差。**如果站点还没上 HTTP/2，chunk 数量控制在 4 个以内**；上了 HTTP/2 再谈细粒度拆分。

## 小结

构建优化的顺序应该是：懒加载 → 按需引入 → vendor 拆分 → 压缩 → 运行时。前两步通常能解决 70% 的问题，后面的收益递减。每次改动都要有前后对比数据，否则很容易陷入「优化了但不知道为什么变快」的状态。
