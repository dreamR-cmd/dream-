<script setup>
import { formatDate } from '@/composables/usePosts'

defineProps({
  post: { type: Object, required: true }
})
</script>

<template>
  <RouterLink :to="`/post/${post.slug}`" class="article-card card">
    <div class="article-card__top">
      <time class="article-card__date">{{ formatDate(post.date) }}</time>
      <span class="article-card__dot">·</span>
      <span class="article-card__meta">{{ post.minutes }} 分钟阅读</span>
    </div>

    <h2 class="article-card__title">{{ post.title }}</h2>
    <p class="article-card__summary">{{ post.summary }}</p>

    <div class="article-card__footer">
      <div class="article-card__tags">
        <span v-for="tag in post.tags" :key="tag" class="tag">{{ tag }}</span>
      </div>
      <span class="article-card__more">阅读 →</span>
    </div>
  </RouterLink>
</template>

<style scoped>
.article-card {
  display: block;
  padding: 22px 24px;
  transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}

.article-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  box-shadow: 0 12px 28px -18px rgba(16, 24, 40, 0.5);
}

.article-card__top {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-family: var(--mono);
  font-size: 12px;
}

.article-card__title {
  margin: 8px 0 8px;
  font-size: 19px;
  line-height: 1.5;
  letter-spacing: -0.01em;
  transition: color 0.15s ease;
}

.article-card:hover .article-card__title {
  color: var(--accent);
}

.article-card__summary {
  margin: 0 0 16px;
  color: var(--muted);
  font-size: 14.5px;
  line-height: 1.75;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.article-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.article-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.article-card__more {
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
  opacity: 0;
  transition: opacity 0.18s ease;
}

.article-card:hover .article-card__more {
  opacity: 1;
}

@media (max-width: 720px) {
  .article-card {
    padding: 18px;
  }
}
</style>
