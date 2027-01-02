<template>
  <div class="hud-w hud-lamps" data-widget="lamps">
    <span
      v-for="id in fields"
      :key="id"
      class="hud-lamp"
      :data-field="id"
      :data-state="lamps[id].state"
      :data-flash="lamps[id].flash"
      :title="infos[id]?.longLabel ?? infos[id]?.label ?? id"
    >
      <i class="hud-lamp-led"></i>{{ infos[id]?.label ?? id }}
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { lampState } from '../../utils/hudLamps'

const props = defineProps({
  fields: { type: Array, required: true },
  infos: { type: Object, default: () => ({}) },
  raws: { type: Object, default: () => ({}) }
})

const lamps = computed(() => Object.fromEntries(props.fields.map(id => [id, lampState(props.raws[id])])))
</script>
