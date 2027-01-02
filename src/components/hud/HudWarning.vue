<template>
  <div class="hud-w hud-warning" :class="{ active }" data-widget="warning" :data-active="active">
    {{ text ?? info?.label ?? field }}
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  field: { type: String, required: true },
  info: { type: Object, default: null },
  raw: { type: null, default: null },
  text: { type: String, default: null }
})

// A bool is on when true; an availability field when it exists and is on. Anything else, and
// missing data, is not a warning.
const active = computed(() => {
  const raw = props.raw
  if (raw === true) return true
  if (raw && typeof raw === 'object' && 'active' in raw) return !!raw.enabled && !!raw.active
  return false
})
</script>
