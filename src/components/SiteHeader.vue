<script setup>
import { ref } from 'vue'
import { site } from '@/config/site'

const navs = [
  { name: '首页', to: '/' },
  { name: '归档', to: '/archive' },
  { name: '标签', to: '/tags' },
  { name: '关于', to: '/about' }
]

const theme = ref(document.documentElement.dataset.theme || 'light')

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset.theme = theme.value
  localStorage.setItem('blog-theme', theme.value)
}
</script>

<template>
  <header class="site-header">
    <div class="container site-header__inner">
      <RouterLink to="/" class="brand">
        <img v-if="site.avatar" :src="site.avatar" :alt="site.name" class="brand__logo" />
        <span v-else class="brand__logo">{{ site.avatarText }}</span>
        <span class="brand__text">{{ site.name }}</span>
        <span class="brand__sub">{{ site.title }}</span>
      </RouterLink>

      <nav class="nav">
        <RouterLink
          v-for="nav in navs"
          :key="nav.to"
          :to="nav.to"
          class="nav__link"
          active-class="is-active"
        >
          {{ nav.name }}
        </RouterLink>
        <button class="icon-btn" :title="theme === 'dark' ? '切换到浅色' : '切换到深色'" @click="toggleTheme">
          {{ theme === 'dark' ? '☀' : '☾' }}
        </button>
      </nav>
    </div>
  </header>
</template>
