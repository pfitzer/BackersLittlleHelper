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
import { shieldFaces } from '../../utils/hudShieldArcs'

// `fields`: the shield faces in the order front, back, left, right
const props = defineProps({
  fields: { type: Array, required: true },
  displays: { type: Object, default: () => ({}) }
})

const faces = computed(() => shieldFaces(props.fields, props.displays))
</script>
