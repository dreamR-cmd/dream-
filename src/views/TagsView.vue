<script setup>
import { computed, ref } from 'vue'
import ArticleCard from '@/components/ArticleCard.vue'
import { allPosts, allTags } from '@/composables/usePosts'

const activeTag = ref('')
const posts = computed(() =>
  activeTag.value ? allPosts.filter((post) => post.tags.includes(activeTag.value)) : allPosts
)
</script>

<template>
  <div class="page">
    <div class="container">
      <h1 class="page-title">标签</h1>
      <p class="page-desc">共 {{ allTags.length }} 个标签，点击筛选文章。</p>

      <div class="tag-cloud card">
        <button
          class="tag-cloud__item"
          :class="{ 'is-active': !activeTag }"
          @click="activeTag = ''"
        >
          <span>全部</span>
          <strong>{{ allPosts.length }}</strong>
        </button>
        <button
          v-for="tag in allTags"
          :key="tag.name"
          class="tag-cloud__item"
          :class="{ 'is-active': activeTag === tag.name }"
          @click="activeTag = activeTag === tag.name ? '' : tag.name"
        >
          <span># {{ tag.name }}</span>
          <strong>{{ tag.count }}</strong>
        </button>
      </div>

      <div class="section-label">{{ activeTag || '全部' }} · {{ posts.length }} 篇</div>
      <div class="post-list">
        <ArticleCard v-for="post in posts" :key="post.slug" :post="post" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.tag-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 20px;
  margin-bottom: 32px;
}

.tag-cloud__item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-soft);
  font-size: 13.5px;
  transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
}

.tag-cloud__item strong {
  color: var(--muted);
  font-family: var(--mono);
  font-size: 11.5px;
  font-weight: 500;
}

.tag-cloud__item:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.tag-cloud__item.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.tag-cloud__item.is-active strong {
  color: var(--accent);
}

.post-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
</style>
