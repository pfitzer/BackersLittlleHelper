import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import HudShell from './components/HudShell.vue'
import i18n from './i18n'
import { getHudId } from './utils/hudRoute'

// HUD overlay windows load the same frontend and render only their HUD on a transparent page
const hudId = getHudId()
if (hudId) {
  document.documentElement.classList.add('hud-root')
  createApp(HudShell, { hudId }).use(i18n).mount('#app')
} else {
  createApp(App).use(i18n).mount('#app')
}
