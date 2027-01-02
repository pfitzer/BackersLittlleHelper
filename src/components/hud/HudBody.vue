<template>
  <div class="hud-w hud-body" :class="levelClass" data-widget="body">
    <svg viewBox="0 0 60 120" aria-hidden="true">
      <defs>
        <clipPath :id="clipId"><rect x="0" :y="120 - fillHeight" width="60" :height="fillHeight" data-part="clip" /></clipPath>
      </defs>
      <g class="hud-body-shape hud-body-outline">
        <circle cx="30" cy="12" r="9" />
        <path d="M18 26 h24 a6 6 0 0 1 6 6 v30 h-7 v-26 h-2 v76 h-9 v-40 h-2 v40 h-9 v-76 h-2 v26 h-7 v-30 a6 6 0 0 1 6 -6 z" />
      </g>
      <g class="hud-body-shape hud-body-fill" :clip-path="`url(#${clipId})`">
        <circle cx="30" cy="12" r="9" />
        <path d="M18 26 h24 a6 6 0 0 1 6 6 v30 h-7 v-26 h-2 v76 h-9 v-40 h-2 v40 h-9 v-76 h-2 v26 h-7 v-30 a6 6 0 0 1 6 -6 z" />
      </g>
    </svg>
    <div class="hud-w-label">{{ info?.label ?? field }}</div>
    <div class="hud-w-text" data-part="text">{{ display?.text ?? '—' }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  field: { type: String, required: true },
  info: { type: Object, default: null },
  display: { type: Object, default: null }
})

let counter = 0
const clipId = `hud-body-clip-${counter++}-${Math.random().toString(36).slice(2, 7)}`

// The figure fills from the feet up by the ratio; no data leaves only the outline
const fillHeight = computed(() => Math.round((props.display?.ratio ?? 0) * 120))
const levelClass = computed(() => (props.display?.level ? `hud-level-${props.display.level}` : ''))
</script>
