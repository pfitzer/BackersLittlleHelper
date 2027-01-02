<template>
  <div class="hud-w hud-pulse" :class="levelClass" data-widget="pulse" :data-active="active">
    <svg viewBox="0 0 120 40" aria-hidden="true">
      <polyline class="hud-pulse-line" data-part="line" pathLength="100" :style="{ animationDuration: `${period}s` }" points="0,20 30,20 36,20 40,8 46,34 52,14 56,20 90,20 96,20 100,12 104,28 108,20 120,20" />
    </svg>
    <div class="hud-pulse-text">
      <div class="hud-w-label">{{ info?.label ?? field }}</div>
      <div class="hud-w-text" data-part="text">{{ display?.text ?? '—' }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  field: { type: String, required: true },
  info: { type: Object, default: null },
  display: { type: Object, default: null },
  raw: { type: null, default: null }
})

const bpm = computed(() => (typeof props.raw === 'number' && Number.isFinite(props.raw) ? props.raw : null))
// The line is still without a usable heart rate; otherwise one sweep per heartbeat, within 0.3..2 s
const active = computed(() => bpm.value !== null && bpm.value > 0)
const period = computed(() => (active.value ? Math.min(Math.max(60 / bpm.value, 0.3), 2) : 2))
const levelClass = computed(() => (props.display?.level ? `hud-level-${props.display.level}` : ''))
</script>
