<script setup>
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import ArticleCard from '@/components/ArticleCard.vue'
import { allPosts, allTags, filterPosts } from '@/composables/usePosts'
import { site } from '@/config/site'

const route = useRoute()
const keyword = ref('')
const activeTag = ref(typeof route.query.tag === 'string' ? route.query.tag : '')

const posts = computed(() => filterPosts({ keyword: keyword.value, tag: activeTag.value }))
const latest = computed(() => allPosts[0])

function toggleTag(tag) {
  activeTag.value = activeTag.value === tag ? '' : tag
}

function clearFilters() {
  keyword.value = ''
  activeTag.value = ''
}
</script>

<template>
  <div class="page">
    <div class="container">
      <section class="hero card">
        <div class="hero__main">
          <div class="hero__badge">writing in public</div>
          <h1 class="hero__title">
            记录全栈开发中的
            <span class="hero__accent">思考与实践</span>
          </h1>
          <p class="hero__desc">{{ site.description }}</p>

          <div class="hero__stats">
            <div class="hero__stat">
              <strong>{{ allPosts.length }}</strong>
              <span>篇文章</span>
            </div>
            <div class="hero__stat">
              <strong>{{ allTags.length }}</strong>
              <span>个标签</span>
            </div>
            <div class="hero__stat">
              <strong>{{ latest?.date.slice(0, 4) || '—' }}</strong>
              <span>最近更新</span>
            </div>
          </div>
        </div>

        <div class="hero__visual" aria-hidden="true">
          <div class="window">
            <div class="window__bar">
              <i></i><i></i><i></i>
              <span>notes.ts</span>
            </div>
            <pre class="window__code"><code><span class="tok-comment">// 今日笔记</span>
<span class="tok-key">const</span> blog = {
  stack: [<span class="tok-str">'Vue 3'</span>, <span class="tok-str">'Spring Boot'</span>],
  cache: <span class="tok-str">'Caffeine + Redis'</span>,
  deploy: <span class="tok-str">'Docker Compose'</span>
}

blog.<span class="tok-fn">publish</span>()</code></pre>
          </div>
        </div>
      </section>

      <section class="toolbar">
        <div class="toolbar__search">
          <span class="toolbar__icon">⌕</span>
          <input v-model="keyword" type="search" placeholder="搜索标题、摘要或标签…" />
        </div>
        <div class="toolbar__tags">
          <button
            class="tag"
            :class="{ 'tag--accent': !activeTag }"
            @click="activeTag = ''"
          >
            全部
          </button>
          <button
            v-for="tag in allTags"
            :key="tag.name"
            class="tag"
            :class="{ 'tag--accent': activeTag === tag.name }"
            @click="toggleTag(tag.name)"
          >
            {{ tag.name }}
          </button>
        </div>
      </section>

      <div class="section-label">
        {{ activeTag ? `标签：${activeTag}` : keyword ? '搜索结果' : '最新文章' }} ·
        {{ posts.length }} 篇
      </div>

      <div v-if="posts.length" class="post-list">
        <ArticleCard v-for="post in posts" :key="post.slug" :post="post" />
      </div>

      <div v-else class="empty card">
        <p>没有找到匹配的文章</p>
        <button class="empty__btn" @click="clearFilters">清空筛选条件</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hero {
  position: relative;
  overflow: hidden;
  padding: 44px 40px 36px;
  margin-bottom: 32px;
  background:
    radial-gradient(900px 320px at 100% -20%, var(--accent-soft), transparent 70%),
    var(--surface);
}

.hero::after {
  content: '';
  position: absolute;
  right: -60px;
  bottom: -80px;
  width: 220px;
  height: 220px;
  border-radius: 50%;
  background: var(--accent-soft);
  filter: blur(10px);
}

.hero__main {
  position: relative;
  z-index: 1;
}

.hero__visual {
  display: none;
  position: relative;
  z-index: 1;
}

@media (min-width: 920px) {
  .hero {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 330px;
    gap: 32px;
    align-items: center;
  }

  .hero__visual {
    display: block;
  }
}

.window {
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  background: #0f1320;
  box-shadow: 0 18px 40px -24px rgba(15, 19, 32, 0.9);
  transform: rotate(-1.2deg);
  overflow: hidden;
}

.window__bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}

.window__bar i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #3a4356;
}

.window__bar i:first-child {
  background: #ff5f57;
}

.window__bar i:nth-child(2) {
  background: #febc2e;
}

.window__bar i:nth-child(3) {
  background: #28c840;
}

.window__bar span {
  margin-left: 6px;
  color: #7a869a;
  font-family: var(--mono);
  font-size: 11px;
}

.window__code {
  margin: 0;
  padding: 16px 18px 20px;
  color: #d6dbea;
  font-family: var(--mono);
  font-size: 12.5px;
  line-height: 1.8;
  overflow: hidden;
}

.tok-comment {
  color: #7a869a;
  font-style: italic;
}

.tok-key {
  color: #c792ea;
}

.tok-str {
  color: #a5d6a7;
}

.tok-fn {
  color: #82aaff;
}

.hero__badge {
  display: inline-block;
  margin-bottom: 18px;
  padding: 3px 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--muted);
  font-family: var(--mono);
  font-size: 11.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.hero__title {
  max-width: 640px;
  margin: 0 0 12px;
  font-size: clamp(28px, 5vw, 42px);
  line-height: 1.25;
  letter-spacing: -0.03em;
}

.hero__accent {
  background: linear-gradient(100deg, var(--accent), color-mix(in srgb, var(--accent) 55%, #a855f7));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.hero__desc {
  max-width: 560px;
  margin: 0 0 28px;
  color: var(--muted);
  font-size: 15.5px;
}

.hero__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 32px;
}

.hero__stat {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.hero__stat strong {
  font-family: var(--mono);
  font-size: 22px;
  letter-spacing: -0.02em;
}

.hero__stat span {
  color: var(--muted);
  font-size: 13px;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  margin-bottom: 28px;
}

.toolbar__search {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 260px;
  max-width: 340px;
  padding: 9px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  transition: border-color 0.15s ease;
}

.toolbar__search:focus-within {
  border-color: var(--accent);
}

.toolbar__icon {
  color: var(--muted);
  font-size: 16px;
  line-height: 1;
}

.toolbar__search input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: 14px;
}

.toolbar__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.toolbar__tags .tag {
  padding: 4px 12px;
  border: 1px solid transparent;
  cursor: pointer;
}

.toolbar__tags .tag:hover {
  background: var(--surface-2);
}

.post-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.empty {
  padding: 48px;
  text-align: center;
  color: var(--muted);
}

.empty__btn {
  padding: 8px 18px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--accent);
  font-size: 13px;
}

@media (max-width: 720px) {
  .hero {
    padding: 28px 20px 26px;
  }

  .hero__stats {
    gap: 20px;
  }

  .toolbar__search {
    max-width: none;
  }
}
</style>
