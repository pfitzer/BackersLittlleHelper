<template>
  <div class="hud-w hud-compass" data-widget="compass">
    <svg viewBox="-30 -30 60 60" aria-hidden="true">
      <circle class="hud-compass-ring" r="26" />
      <text v-for="mark in marks" :key="mark.text" class="hud-compass-mark" :x="mark.x" :y="mark.y">{{ mark.text }}</text>
      <polygon class="hud-compass-needle" data-part="needle" points="0,-20 4,4 0,0 -4,4" :transform="`rotate(${degrees})`" />
    </svg>
    <div>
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

const marks = [
  { text: 'N', x: 0, y: -16 },
  { text: 'E', x: 17, y: 3 },
  { text: 'S', x: 0, y: 22 },
  { text: 'W', x: -17, y: 3 }
]

/** Heading in degrees, 0..360. Missing or invalid data points north. */
function normalizeHeading(value) {
  const number = typeof value === 'number' ? value : NaN
  if (!Number.isFinite(number)) return 0
  return ((number % 360) + 360) % 360
}

const degrees = computed(() => normalizeHeading(props.raw))
</script>
