<template>
  <div class="hud-w hud-chips" data-widget="chips">
    <span v-for="id in fields" :key="id" class="hud-chip" :title="infos[id]?.longLabel ?? infos[id]?.label ?? id" :data-field="id">
      {{ displays[id]?.text ?? '—' }}
    </span>
  </div>
</template>

<script setup>
defineProps({
  fields: { type: Array, required: true },
  infos: { type: Object, default: () => ({}) },
  displays: { type: Object, default: () => ({}) }
})
</script>
