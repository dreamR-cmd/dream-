<script setup>
import { archive, allPosts } from '@/composables/usePosts'
</script>

<template>
  <div class="page">
    <div class="container">
      <h1 class="page-title">归档</h1>
      <p class="page-desc">共 {{ allPosts.length }} 篇文章，按发布时间倒序排列。</p>

      <div v-for="group in archive" :key="group.year" class="archive-group">
        <div class="archive-group__year">
          <span>{{ group.year }}</span>
          <small>{{ group.posts.length }} 篇</small>
        </div>

        <ul class="archive-list">
          <li v-for="post in group.posts" :key="post.slug" class="archive-item">
            <RouterLink :to="`/post/${post.slug}`" class="archive-item__link">
              <time class="archive-item__date">{{ post.date.slice(5) }}</time>
              <span class="archive-item__title">{{ post.title }}</span>
              <span class="archive-item__tags">
                <span v-for="tag in post.tags" :key="tag" class="tag">{{ tag }}</span>
              </span>
            </RouterLink>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.archive-group {
  margin-bottom: 36px;
}

.archive-group__year {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border);
  font-family: var(--mono);
}

.archive-group__year span {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.archive-group__year small {
  color: var(--muted);
  font-size: 12px;
}

.archive-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.archive-item__link {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
  padding: 11px 14px;
  border-radius: 10px;
  transition: background-color 0.15s ease;
}

.archive-item__link:hover {
  background: var(--surface);
}

.archive-item__date {
  color: var(--muted);
  font-family: var(--mono);
  font-size: 12.5px;
}

.archive-item__title {
  flex: 1 1 220px;
  font-size: 15px;
  font-weight: 500;
  transition: color 0.15s ease;
}

.archive-item__link:hover .archive-item__title {
  color: var(--accent);
}

.archive-item__tags {
  display: flex;
  gap: 6px;
}

@media (max-width: 720px) {
  .archive-item__tags {
    display: none;
  }
}
</style>
