<template>
  <div class="hud-w hud-silhouette" :class="levelClass" data-widget="silhouette" :data-category="category">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath :id="clipId"><rect x="0" :y="100 - fillHeight" width="100" :height="fillHeight" data-part="clip" /></clipPath>
      </defs>
      <g v-for="face in faces" :key="face.name" :class="face.levelClass" :data-face="face.name">
        <path class="hud-shield-track" :d="face.path" pathLength="100" />
        <path class="hud-shield-arc" data-part="arc" :d="face.path" pathLength="100" :stroke-dasharray="`${face.filled} 100`" />
      </g>
      <g transform="translate(19 19) scale(0.62)">
        <path class="hud-silhouette-outline" :d="SHAPES[category]" />
        <path class="hud-silhouette-fill" data-part="fill" :d="SHAPES[category]" :clip-path="`url(#${clipId})`" />
      </g>
    </svg>
    <div class="hud-w-label">{{ info?.label ?? 'HULL' }}</div>
    <div class="hud-w-text" data-part="text">{{ display?.text ?? '—' }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { shieldFaces } from '../../utils/hudShieldArcs'
import { SHAPES, shipCategory } from '../../utils/shipSilhouettes'

// `fields`: hull, the four shield faces (front, back, left, right), the ship name and the vehicle type
const props = defineProps({
  fields: { type: Array, required: true },
  infos: { type: Object, default: () => ({}) },
  displays: { type: Object, default: () => ({}) },
  raws: { type: Object, default: () => ({}) }
})

let counter = 0
const clipId = `hud-silhouette-clip-${counter++}-${Math.random().toString(36).slice(2, 7)}`

const [hull, front, back, left, right, name, type] = props.fields
const info = computed(() => props.infos[hull] ?? null)
const display = computed(() => props.displays[hull] ?? null)
const faces = computed(() => shieldFaces([front, back, left, right], props.displays))
const category = computed(() => shipCategory(props.raws[name], props.raws[type]))
// The ship fills from the stern up by the hull ratio; no data leaves only the outline
const fillHeight = computed(() => Math.round((display.value?.ratio ?? 0) * 100))
const levelClass = computed(() => (display.value?.level ? `hud-level-${display.value.level}` : ''))
</script>
