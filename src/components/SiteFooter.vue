<script setup>
import { site } from '@/config/site'
const year = new Date().getFullYear()
// 写作后台只在本地开发时出现，部署后自动隐藏
const isDev = import.meta.env.DEV
</script>

<template>
  <footer class="site-footer">
    <div class="container site-footer__inner">
      <span>© {{ year }} {{ site.author }} · 用 Vue 3 + Vite 构建</span>
      <span class="site-footer__links">
        <RouterLink v-if="isDev" to="/admin">写作后台</RouterLink>
        <a v-for="link in site.links" :key="link.label" :href="link.url" target="_blank" rel="noreferrer">
          {{ link.label }}
        </a>
      </span>
    </div>
  </footer>
</template>

<style scoped>
.site-footer__links {
  display: flex;
  gap: 18px;
}
</style>
