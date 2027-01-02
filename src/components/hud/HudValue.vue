<template>
  <div class="hud-w hud-value" :class="levelClass" data-widget="value">
    <span class="hud-w-label">{{ info?.label ?? field }}</span>
    <span class="hud-w-text" data-part="text">{{ display?.text ?? '—' }}</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  field: { type: String, required: true },
  info: { type: Object, default: null },
  display: { type: Object, default: null }
})

const levelClass = computed(() => (props.display?.level ? `hud-level-${props.display.level}` : ''))
</script>
