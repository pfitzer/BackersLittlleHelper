<template>
  <div class="hud-frame" :class="{ editing: editMode, frameless: !showFrame }" :data-hud="hudId">
    <div v-if="editMode" class="hud-drag" data-tauri-drag-region>
      <span data-tauri-drag-region>{{ $t('hud.editHint') }}</span>
    </div>

    <div class="hud-content" :style="contentStyle">
      <div ref="panel" class="hud-panel" :data-hud="hudId" :style="panelStyle">
        <div v-if="showFrame" class="hud-title">{{ $t(`hud.names.${hudId}`) }}</div>
        <HudRenderer v-if="layout.widgets.length" :layout="layout" :catalog="data.catalog.value" :fields="data.fields.value" :display="data.display.value" :contract="data.contract.value" />
        <div v-else class="hud-row" data-testid="not-available">{{ $t('hud.notAvailable') }}</div>
        <div v-if="layout.widgets.length && !data.connected.value" class="hud-row hud-offline" data-testid="offline">{{ $t('hud.noConnection') }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import HudRenderer from './hud/HudRenderer.vue'
import { useHudData } from '../composables/useHudData'
import { loadHudLayout, layoutFields } from '../utils/hudLayouts'

const props = defineProps({
  hudId: { type: String, required: true },
  // undefined: fake data when not running inside Tauri
  mock: { type: Boolean, default: undefined }
})

const panel = ref(null)
const editMode = ref(false)
const style = ref({ scale: 1, opacity: 1, frame: false, backdrop: 0 })
// The frame is always shown while editing, so the player sees the area of the window
const showFrame = computed(() => style.value.frame || editMode.value)
const layout = ref({ widgets: [] })
const data = useHudData(`hud-${props.hudId}`, props.mock === undefined ? {} : { mock: props.mock })
const unlisten = []

// A dark box without border behind the widgets (only when the frame is off)
const panelStyle = computed(() => (showFrame.value || !style.value.backdrop
  ? {}
  : { background: `rgba(0, 11, 17, ${style.value.backdrop})`, padding: '6px 10px' }))

// Scaling shrinks/grows the content inside the window, so the window size stays what the player set
const contentStyle = computed(() => ({
  transform: `scale(${style.value.scale})`,
  transformOrigin: 'top left',
  width: `${100 / style.value.scale}%`,
  height: `${100 / style.value.scale}%`,
  opacity: style.value.opacity
}))

// The window must be big enough for the content (a saved size from an older layout can be too small).
// It only ever grows here: the player can make it bigger, and the scale setting resizes it too.
const WINDOW_MARGIN = 8
async function fitToContent() {
  const element = panel.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  const needWidth = rect.right + WINDOW_MARGIN
  const needHeight = rect.bottom + WINDOW_MARGIN
  if (needWidth <= window.innerWidth + 1 && needHeight <= window.innerHeight + 1) return
  const ratio = window.devicePixelRatio || 1
  try {
    await invoke('resize_hud', {
      id: props.hudId,
      width: Math.ceil(Math.max(needWidth, window.innerWidth) * ratio),
      height: Math.ceil(Math.max(needHeight, window.innerHeight) * ratio)
    })
  } catch (error) {
    console.error('Error resizing HUD:', error)
  }
}
let observer = null

onMounted(async () => {
  try {
    const state = await invoke('hud_state', { id: props.hudId })
    style.value = { scale: state.scale, opacity: state.opacity, frame: !!state.frame, backdrop: state.backdrop ?? 0 }
    editMode.value = state.editMode
    unlisten.push(
      await listen('hud://edit-mode', event => { editMode.value = !!event.payload.enabled }),
      await listen('hud://style', event => {
        if (event.payload.id === props.hudId) style.value = { scale: event.payload.scale, opacity: event.payload.opacity, frame: !!event.payload.frame, backdrop: event.payload.backdrop ?? 0 }
      })
    )
  } catch (error) {
    console.error('Error starting HUD:', error)
  }
  try {
    layout.value = await loadHudLayout(props.hudId)
    if (layout.value.widgets.length) await data.start(layoutFields(layout.value))
  } catch (error) {
    console.error('Error starting HUD data:', error)
  }
  await nextTick()
  fitToContent()
  if (typeof window.ResizeObserver !== 'undefined' && panel.value) {
    observer = new window.ResizeObserver(() => fitToContent())
    observer.observe(panel.value)
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  unlisten.forEach(stop => stop())
  data.dispose()
})

defineExpose({ editMode, style, layout, data, showFrame, fitToContent })
</script>

<style scoped>
.hud-frame {
  position: fixed;
  inset: 0;
  overflow: hidden;
  font-family: monospace;
  color: #e2e8f0;
}
.hud-frame.editing {
  outline: 2px dashed rgba(59, 130, 246, 0.9);
  outline-offset: -2px;
  background: rgba(0, 11, 17, 0.35);
}
.hud-drag {
  position: absolute;
  inset: 0 0 auto 0;
  z-index: 2;
  padding: 2px 8px;
  font-size: 11px;
  background: rgba(59, 130, 246, 0.85);
  color: #fff;
  cursor: move;
  user-select: none;
}
.hud-content { position: absolute; top: 0; left: 0; }
.hud-panel {
  /* as wide as the widgets: the border and the backdrop must never end in the middle of them */
  width: max-content;
  margin: 28px 8px 8px;
  padding: 8px 12px;
  background: rgba(0, 11, 17, 0.6);
  border: 1px solid rgba(59, 130, 246, 0.5);
}
.hud-frame.frameless:not(.editing) .hud-panel {
  background: transparent;
  border-color: transparent;
  padding: 0;
  margin: 8px;
  /* no box behind the widgets any more: keep them readable over the game */
  text-shadow: 0 0 3px #000, 0 0 6px rgba(0, 0, 0, 0.9);
}
.hud-title { color: #3b82f6; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 4px; }
.hud-row { display: flex; justify-content: space-between; gap: 16px; font-size: 13px; }
.hud-offline { opacity: 0.6; margin-top: 6px; }
</style>
