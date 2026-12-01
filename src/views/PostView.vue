<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ArticleCard from '@/components/ArticleCard.vue'
import { formatDate, getNeighbors, getPost, getRelated } from '@/composables/usePosts'

const route = useRoute()
const router = useRouter()
const contentRef = ref(null)
const activeId = ref('')

const post = computed(() => getPost(route.params.slug))
const neighbors = computed(() => getNeighbors(route.params.slug))
const related = computed(() => (post.value ? getRelated(post.value) : []))

watch(
  () => post.value?.title,
  (title) => {
    if (title) document.title = `${title} · DevNotes`
  },
  { immediate: true }
)

watch(
  () => route.params.slug,
  () => {
    activeId.value = ''
    window.scrollTo({ top: 0 })
  }
)

function goAnchor(id) {
  const el = contentRef.value?.querySelector(`#${CSS.escape(id)}`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

let observer = null

function observeHeadings() {
  observer?.disconnect()
  if (!post.value || !contentRef.value) return

  const headings = contentRef.value.querySelectorAll('h2[id], h3[id]')
  observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (visible.length) activeId.value = visible[0].target.id
    },
    { rootMargin: '-88px 0px -70% 0px', threshold: 0 }
  )

  headings.forEach((heading) => observer.observe(heading))
}

onMounted(() => nextTick(observeHeadings))
watch(() => post.value?.slug, () => nextTick(observeHeadings))
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="page">
    <div v-if="post" class="container">
      <div class="post-layout">
        <article class="post card">
          <RouterLink to="/" class="post__back">← 返回文章列表</RouterLink>

          <header class="post__header">
            <div class="post__meta">
              <time>{{ formatDate(post.date) }}</time>
              <span>·</span>
              <span>{{ post.minutes }} 分钟阅读</span>
              <span>·</span>
              <span>{{ post.chars }} 字</span>
            </div>
            <h1 class="post__title">{{ post.title }}</h1>
            <p v-if="post.summary" class="post__summary">{{ post.summary }}</p>
            <div class="post__tags">
              <RouterLink
                v-for="tag in post.tags"
                :key="tag"
                :to="{ name: 'home', query: { tag } }"
                class="tag"
              >
                {{ tag }}
              </RouterLink>
            </div>
          </header>

          <div ref="contentRef" class="markdown-body" v-html="post.html"></div>

          <footer class="post__footer">
            <div class="post__nav">
              <RouterLink
                v-if="neighbors.prev"
                :to="`/post/${neighbors.prev.slug}`"
                class="post__nav-item"
              >
                <span class="post__nav-label">← 上一篇</span>
                <span class="post__nav-title">{{ neighbors.prev.title }}</span>
              </RouterLink>
              <RouterLink
                v-if="neighbors.next"
                :to="`/post/${neighbors.next.slug}`"
                class="post__nav-item post__nav-item--right"
              >
                <span class="post__nav-label">下一篇 →</span>
                <span class="post__nav-title">{{ neighbors.next.title }}</span>
              </RouterLink>
            </div>
          </footer>
        </article>

        <aside v-if="post.toc.length" class="toc">
          <div class="toc__inner card">
            <div class="toc__title">目录</div>
            <nav>
              <button
                v-for="item in post.toc"
                :key="item.id"
                class="toc__link"
                :class="{ 'is-active': activeId === item.id, 'is-sub': item.level === 3 }"
                @click="goAnchor(item.id)"
              >
                {{ item.text }}
              </button>
            </nav>
          </div>
        </aside>
      </div>

      <section v-if="related.length" class="related">
        <div class="section-label">相关文章</div>
        <div class="related__list">
          <ArticleCard v-for="item in related" :key="item.slug" :post="item" />
        </div>
      </section>
    </div>

    <div v-else class="container">
      <div class="empty card">
        <h2>文章不存在</h2>
        <p>它可能被删除或链接有误。</p>
        <button class="empty__btn" @click="router.push('/')">回到首页</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.post-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 32px;
}

@media (min-width: 1024px) {
  .post-layout {
    grid-template-columns: minmax(0, 1fr) 220px;
    align-items: start;
  }
}

.post {
  padding: 40px 44px 32px;
}

.post__back {
  display: inline-block;
  margin-bottom: 20px;
  color: var(--muted);
  font-size: 13px;
  transition: color 0.15s ease;
}

.post__back:hover {
  color: var(--accent);
}

.post__header {
  padding-bottom: 24px;
  margin-bottom: 28px;
  border-bottom: 1px solid var(--border);
}

.post__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-family: var(--mono);
  font-size: 12.5px;
}

.post__title {
  margin: 12px 0 10px;
  font-size: clamp(25px, 4vw, 34px);
  line-height: 1.32;
  letter-spacing: -0.02em;
}

.post__summary {
  margin: 0 0 18px;
  color: var(--muted);
  font-size: 15px;
}

.post__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.post__footer {
  margin-top: 40px;
  padding-top: 24px;
  border-top: 1px solid var(--border);
}

.post__nav {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  justify-content: space-between;
}

.post__nav-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 46%;
  padding: 12px 16px;
  border: 1px solid var(--border);
  border-radius: 10px;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.post__nav-item:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.post__nav-item--right {
  margin-left: auto;
  text-align: right;
}

.post__nav-label {
  color: var(--muted);
  font-family: var(--mono);
  font-size: 11.5px;
}

.post__nav-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}

.toc {
  position: sticky;
  top: 88px;
}

.toc__inner {
  padding: 16px;
}

.toc__title {
  margin-bottom: 10px;
  color: var(--muted);
  font-family: var(--mono);
  font-size: 11.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.toc__link {
  display: block;
  width: 100%;
  padding: 5px 8px;
  border: none;
  border-left: 2px solid transparent;
  border-radius: 0 6px 6px 0;
  background: none;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.5;
  text-align: left;
  transition: color 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
}

.toc__link:hover {
  color: var(--text);
  background: var(--surface-2);
}

.toc__link.is-sub {
  padding-left: 18px;
  font-size: 12.5px;
}

.toc__link.is-active {
  border-left-color: var(--accent);
  color: var(--accent);
  background: var(--accent-soft);
}

.related {
  margin-top: 40px;
}

.related__list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
}

.empty {
  margin-top: 40px;
  padding: 56px 32px;
  text-align: center;
  color: var(--muted);
}

.empty h2 {
  color: var(--text);
}

.empty__btn {
  margin-top: 14px;
  padding: 8px 18px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--accent);
  font-size: 13px;
}

@media (max-width: 720px) {
  .post {
    padding: 24px 18px;
  }

  .post__nav-item {
    max-width: 100%;
  }
}
</style>
