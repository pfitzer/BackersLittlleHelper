<template>
  <div class="hud-w hud-ring" :class="levelClass" data-widget="ring">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle class="hud-ring-track" cx="50" cy="50" :r="RADIUS" />
      <circle class="hud-ring-arc" data-part="arc" cx="50" cy="50" :r="RADIUS" :stroke-dasharray="`${filled} ${CIRCUMFERENCE}`" transform="rotate(-90 50 50)" />
      <text class="hud-ring-text" data-part="text" x="50" y="54" text-anchor="middle">{{ display?.text ?? '—' }}</text>
    </svg>
    <div class="hud-w-label">{{ info?.label ?? field }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  field: { type: String, required: true },
  info: { type: Object, default: null },
  display: { type: Object, default: null }
})

const RADIUS = 40
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

// No ratio (no data or not a gauge) draws an empty ring, never a full one
const filled = computed(() => (props.display?.ratio ?? 0) * CIRCUMFERENCE)
const levelClass = computed(() => (props.display?.level ? `hud-level-${props.display.level}` : ''))
</script>
