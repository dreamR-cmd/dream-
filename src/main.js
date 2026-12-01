import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './styles/global.css'
import './styles/markdown.css'
import { init } from './composables/usePosts'

async function bootstrap() {
  try {
    await init()
  } catch (err) {
    console.warn('[usePosts] 初始化失败：', err.message)
  }
  createApp(App).use(router).mount('#app')
}

bootstrap()
