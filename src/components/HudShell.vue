<template>
  <div class="hud-frame" :class="{ editing: editMode }" :data-hud="hudId">
    <div v-if="editMode" class="hud-drag" data-tauri-drag-region>
      <span data-tauri-drag-region>{{ $t('hud.editHint') }}</span>
    </div>

    <div class="hud-content" :style="contentStyle">
      <div v-if="hudId === 'preview'" class="hud-panel" data-testid="preview">
        <div class="hud-title">{{ $t('hud.names.preview') }}</div>
        <div v-for="id in fields" :key="id" class="hud-row">
          <span class="hud-label">{{ $t(`telemetry.live.fields.${id}`) }}</span>
          <span class="hud-value" :data-field="id">{{ formatValue(values[id]) }}</span>
        </div>
      </div>
      <div v-else class="hud-panel" data-testid="not-available">
        <div class="hud-title">{{ $t(`hud.names.${hudId}`) }}</div>
        <div class="hud-row">{{ $t('hud.notAvailable') }}</div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

const props = defineProps({ hudId: { type: String, required: true } })

const PREVIEW_FIELDS = ['locomotion', 'operator_mode', 'veh_name', 'speed', 'alt']
const fields = PREVIEW_FIELDS

const editMode = ref(false)
const style = ref({ scale: 1, opacity: 1 })
const values = ref({})
const unlisten = []

// Scaling shrinks/grows the content inside the window, so the window size stays what the player set
const contentStyle = computed(() => ({
  transform: `scale(${style.value.scale})`,
  transformOrigin: 'top left',
  width: `${100 / style.value.scale}%`,
  height: `${100 / style.value.scale}%`,
  opacity: style.value.opacity
}))

function formatValue(value) {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(1)
  if (typeof value === 'object') return value.name ?? String(value.ordinal ?? '—')
  return String(value)
}

onMounted(async () => {
  try {
    const state = await invoke('hud_state', { id: props.hudId })
    style.value = { scale: state.scale, opacity: state.opacity }
    editMode.value = state.editMode
    unlisten.push(
      await listen('hud://edit-mode', event => { editMode.value = !!event.payload.enabled }),
      await listen('hud://style', event => {
        if (event.payload.id === props.hudId) style.value = { scale: event.payload.scale, opacity: event.payload.opacity }
      }),
      await listen('telemetry://frame', event => { values.value = event.payload.fields ?? {} })
    )
  } catch (error) {
    console.error('Error starting HUD:', error)
  }
})

onBeforeUnmount(() => unlisten.forEach(stop => stop()))

defineExpose({ editMode, style, values, formatValue })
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
  margin: 28px 8px 8px;
  padding: 8px 12px;
  background: rgba(0, 11, 17, 0.6);
  border: 1px solid rgba(59, 130, 246, 0.5);
}
.hud-title { color: #3b82f6; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 4px; }
.hud-row { display: flex; justify-content: space-between; gap: 16px; font-size: 13px; }
.hud-label { opacity: 0.7; }
</style>
