<template>
  <div class="hud-w hud-log" data-widget="log">
    <div class="hud-w-label">{{ info?.label ?? field }}</div>
    <ul>
      <li v-for="entry in entries" :key="entry.id" data-part="entry">
        <span class="hud-log-time">{{ entry.time }}</span>
        <span>{{ entry.text }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  field: { type: String, required: true },
  info: { type: Object, default: null },
  display: { type: Object, default: null },
  max: { type: Number, default: 5 }
})

const entries = ref([])
let counter = 0

const pad = n => String(n).padStart(2, '0')
const clock = () => {
  const now = new Date()
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
}

// Lists the changes of the value, newest first. Missing data is not an event.
watch(
  () => props.display?.text,
  text => {
    if (!text || text === '—' || text === entries.value[0]?.text) return
    entries.value = [{ id: counter++, time: clock(), text }, ...entries.value].slice(0, props.max)
  },
  { immediate: true }
)
</script>
