<template>
  <div class="hud-w hud-bar" :class="levelClass" data-widget="bar">
    <div class="hud-bar-head">
      <span class="hud-w-label">{{ info?.label ?? field }}</span>
      <span class="hud-w-text" data-part="text">{{ display?.text ?? '—' }}</span>
    </div>
    <div class="hud-bar-track">
      <div class="hud-bar-fill" data-part="fill" :style="{ width: `${percent}%` }"></div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  field: { type: String, required: true },
  info: { type: Object, default: null },
  display: { type: Object, default: null }
})

// No ratio (no data or not a gauge) shows an empty bar, never a full one
const percent = computed(() => Math.round((props.display?.ratio ?? 0) * 100))
const levelClass = computed(() => (props.display?.level ? `hud-level-${props.display.level}` : ''))
</script>
