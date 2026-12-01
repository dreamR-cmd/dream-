<script setup>
import { allPosts, allTags } from '@/composables/usePosts'
import { site } from '@/config/site'

const stacks = [
  { label: '前端', items: ['Vue 3', 'Vite', 'TypeScript', 'Pinia', 'Element Plus'] },
  { label: '后端', items: ['Java', 'Spring Boot', 'MyBatis-Plus', 'Spring Security'] },
  { label: '数据', items: ['MySQL', 'Redis', 'Elasticsearch', 'Caffeine'] },
  { label: '运维', items: ['Docker', 'Nginx', 'GitHub Actions', 'Linux'] }
]
</script>

<template>
  <div class="page">
    <div class="container about">
      <section class="profile card">
        <div class="profile__avatar">{{ site.avatarText }}</div>
        <div class="profile__body">
          <h1 class="profile__name">{{ site.author }}</h1>
          <p class="profile__role">全栈开发工程师</p>
          <p class="profile__bio">
            写代码，也写代码背后的取舍。这个博客用来沉淀我在实际项目里遇到的问题、
            读源码时的理解，以及一些还需要被验证的想法。
          </p>
          <div class="profile__links">
            <a
              v-for="link in site.links"
              :key="link.label"
              :href="link.url"
              target="_blank"
              rel="noreferrer"
              class="profile__link"
            >
              {{ link.label }} ↗
            </a>
          </div>
        </div>
      </section>

      <section class="stats">
        <div class="stats__item card">
          <strong>{{ allPosts.length }}</strong>
          <span>篇文章</span>
        </div>
        <div class="stats__item card">
          <strong>{{ allTags.length }}</strong>
          <span>个标签</span>
        </div>
        <div class="stats__item card">
          <strong>{{ allPosts.reduce((sum, post) => sum + post.chars, 0) }}</strong>
          <span>累计字数</span>
        </div>
      </section>

      <section class="stack">
        <div class="section-label">技术栈</div>
        <div class="stack__grid">
          <div v-for="group in stacks" :key="group.label" class="stack__group card">
            <h3>{{ group.label }}</h3>
            <div class="stack__tags">
              <span v-for="item in group.items" :key="item" class="tag">{{ item }}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="about-note card">
        <h3>关于这个站点</h3>
        <p>
          站点使用 Vue 3 + Vite 搭建，文章以 Markdown 文件存放于
          <code>src/posts</code> 目录，构建时由 <code>import.meta.glob</code> 静态收集并渲染，
          没有后端与数据库，可部署到任意静态托管平台。
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.about {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.profile {
  display: flex;
  gap: 24px;
  padding: 32px;
  background:
    radial-gradient(700px 260px at 0% 0%, var(--accent-soft), transparent 70%),
    var(--surface);
}

.profile__avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 76px;
  height: 76px;
  border-radius: 20px;
  background: var(--accent);
  color: #fff;
  font-family: var(--mono);
  font-size: 32px;
  font-weight: 800;
}

.profile__name {
  margin: 0 0 4px;
  font-size: 26px;
  letter-spacing: -0.02em;
}

.profile__role {
  margin: 0 0 14px;
  color: var(--accent);
  font-family: var(--mono);
  font-size: 13px;
  letter-spacing: 0.04em;
}

.profile__bio {
  margin: 0 0 18px;
  color: var(--muted);
  font-size: 15px;
}

.profile__links {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.profile__link {
  padding: 6px 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text-soft);
  font-size: 13px;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.profile__link:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 16px;
}

.stats__item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 20px 24px;
}

.stats__item strong {
  font-family: var(--mono);
  font-size: 24px;
  letter-spacing: -0.02em;
}

.stats__item span {
  color: var(--muted);
  font-size: 13px;
}

.stack__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
}

.stack__group {
  padding: 20px 22px;
}

.stack__group h3 {
  margin: 0 0 12px;
  font-size: 15px;
}

.stack__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.about-note {
  padding: 24px 26px;
}

.about-note h3 {
  margin: 0 0 8px;
  font-size: 16px;
}

.about-note p {
  margin: 0;
  color: var(--muted);
  font-size: 14.5px;
}

.about-note code {
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--surface-2);
  font-family: var(--mono);
  font-size: 0.88em;
}

@media (max-width: 720px) {
  .profile {
    flex-direction: column;
    padding: 24px 20px;
  }
}
</style>
