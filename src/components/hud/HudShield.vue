<template>
  <div class="hud-w hud-shield" data-widget="shield">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g v-for="face in faces" :key="face.name" :class="face.levelClass" :data-face="face.name">
        <path class="hud-shield-track" :d="face.path" pathLength="100" />
        <path class="hud-shield-arc" data-part="arc" :d="face.path" pathLength="100" :stroke-dasharray="`${face.filled} 100`" />
      </g>
      <polygon class="hud-shield-ship" points="50,34 60,64 50,58 40,64" />
    </svg>
    <div class="hud-w-label">{{ $t('hud.shields') }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

// `fields`: the shield faces in the order front, back, left, right
const props = defineProps({
  fields: { type: Array, required: true },
  displays: { type: Object, default: () => ({}) }
})

const RADIUS = 40
const SPAN = 76 // degrees covered by one face
const CENTRES = { front: -90, right: 0, back: 90, left: 180 }
const ORDER = ['front', 'back', 'left', 'right']

const point = degrees => {
  const radians = (degrees * Math.PI) / 180
  return `${(50 + RADIUS * Math.cos(radians)).toFixed(2)} ${(50 + RADIUS * Math.sin(radians)).toFixed(2)}`
}
const arc = centre => `M ${point(centre - SPAN / 2)} A ${RADIUS} ${RADIUS} 0 0 1 ${point(centre + SPAN / 2)}`

// No ratio (no data) draws an empty face, never a full one
const faces = computed(() =>
  ORDER.map((name, index) => {
    const display = props.displays[props.fields[index]]
    return {
      name,
      path: arc(CENTRES[name]),
      filled: Math.round((display?.ratio ?? 0) * 100),
      levelClass: display?.level ? `hud-level-${display.level}` : ''
    }
  })
)
</script>
