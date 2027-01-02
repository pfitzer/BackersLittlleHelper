<template>
  <div class="hud-w hud-thermo" :class="levelClass" data-widget="thermo">
    <svg viewBox="0 0 30 100" aria-hidden="true">
      <rect class="hud-thermo-tube" x="11" y="4" width="8" height="78" rx="4" />
      <rect v-for="zone in zones" :key="zone.key" :class="['hud-thermo-zone', `hud-zone-${zone.level}`]" x="11" :y="zone.y" width="8" :height="zone.height" />
      <circle class="hud-thermo-bulb" cx="15" cy="88" r="8" />
      <line v-if="position !== null" class="hud-thermo-marker" data-part="marker" x1="5" x2="25" :y1="markerY" :y2="markerY" />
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
  raw: { type: null, default: null },
  min: { type: Number, default: null },
  max: { type: Number, default: null }
})

const TOP = 4
const HEIGHT = 78

// A gauge delivers { current, max }; a plain number is the reading itself
const reading = computed(() => {
  const raw = props.raw
  const value = raw && typeof raw === 'object' ? raw.current : raw
  return typeof value === 'number' && Number.isFinite(value) ? value : null
})

const limits = computed(() => [...(props.info?.low ?? []), ...(props.info?.high ?? [])].filter(v => typeof v === 'number'))
const bounds = computed(() => {
  if (props.min !== null && props.max !== null && props.max > props.min) return [props.min, props.max]
  const all = limits.value
  if (!all.length) return null
  const low = Math.min(...all)
  const high = Math.max(...all)
  const pad = Math.max((high - low) * 0.5, 1)
  return [low - pad, high + pad]
})

const yOf = value => {
  const [min, max] = bounds.value
  return TOP + HEIGHT * (1 - Math.min(Math.max((value - min) / (max - min), 0), 1))
}

const position = computed(() => (bounds.value && reading.value !== null ? reading.value : null))
const markerY = computed(() => (position.value === null ? 0 : yOf(position.value)))

// Coloured bands of the tube: where the catalog limits start to warn
const zones = computed(() => {
  if (!bounds.value) return []
  const result = []
  const names = ['warning', 'danger', 'critical']
  const [min, max] = bounds.value
  const low = props.info?.low ?? []
  const high = props.info?.high ?? []
  names.forEach((level, index) => {
    if (typeof low[index] === 'number') result.push({ key: `low-${level}`, level, y: yOf(low[index]), height: TOP + HEIGHT - yOf(low[index]) })
    if (typeof high[index] === 'number') result.push({ key: `high-${level}`, level, y: TOP, height: yOf(high[index]) - TOP })
  })
  void min
  void max
  // Paint the mildest band first so the stronger ones lie on top
  return result.sort((a, b) => names.indexOf(a.level) - names.indexOf(b.level))
})

const levelClass = computed(() => (props.display?.level ? `hud-level-${props.display.level}` : ''))
</script>
