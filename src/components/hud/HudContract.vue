<template>
  <div v-if="contract" class="hud-w hud-contract" :class="{ pending: contract.pending }" data-widget="contract">
    <div class="hud-w-label">{{ $t('hud.contract') }}</div>
    <div class="hud-contract-title" data-part="title">{{ contract.title || '…' }}</div>
    <div v-if="contract.giver" class="hud-contract-giver">{{ contract.giver }}</div>
    <div v-if="contract.objective" class="hud-contract-objective" data-part="objective">{{ contract.objective }}</div>
    <div v-if="contract.total > 0" class="hud-contract-progress">
      <div class="hud-bar-track"><div class="hud-bar-fill" data-part="progress" :style="{ width: `${progress}%` }"></div></div>
      <span>{{ contract.completed }}/{{ contract.total }}</span>
    </div>
    <div v-if="remaining" class="hud-contract-time" data-part="time">{{ remaining }}</div>
  </div>
  <div v-else class="hud-w hud-contract none" data-widget="contract">
    <div class="hud-w-label">{{ $t('hud.contract') }}</div>
    <div class="hud-contract-title" data-part="none">{{ $t('hud.noContract') }}</div>
  </div>
</template>

<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'

const props = defineProps({
  contract: { type: Object, default: null },
  // The clock, for tests
  now: { type: Function, default: () => Date.now() }
})

const tick = ref(props.now())
let timer = null
onMounted(() => { timer = setInterval(() => { tick.value = props.now() }, 1000) })
onBeforeUnmount(() => clearInterval(timer))

const progress = computed(() => {
  const { completed, total } = props.contract ?? {}
  return total > 0 ? Math.round((Math.min(completed, total) / total) * 100) : 0
})

const remaining = computed(() => {
  const end = props.contract?.endsAtMs
  if (typeof end !== 'number') return ''
  const seconds = Math.max(Math.ceil((end - tick.value) / 1000), 0)
  const pad = n => String(n).padStart(2, '0')
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return h > 0 ? `${h}:${pad(m)}:${pad(seconds % 60)}` : `${m}:${pad(seconds % 60)}`
})
</script>
