<template>
  <div class="hud-widgets" :class="layout.direction === 'horizontal' ? 'horizontal' : 'vertical'" data-testid="hud-widgets">
    <HudWidget v-for="(widget, index) in layout.widgets" :key="index" :widget="widget" :catalog="catalog" :fields="fields" :display="display" :contract="contract" />
  </div>
</template>

<script setup>
import './hud.css'
import HudWidget from './HudWidget.vue'

defineProps({
  layout: { type: Object, required: true },
  catalog: { type: Object, default: () => ({}) },
  fields: { type: Object, default: () => ({}) },
  display: { type: Object, default: () => ({}) },
  contract: { type: Object, default: null }
})
</script>
