<template>
  <div class="hud-widgets" data-testid="hud-widgets">
    <template v-for="(widget, index) in layout.widgets" :key="index">
      <HudChips v-if="widget.type === 'chips'" :fields="widget.fields" :infos="catalog" :displays="display" />
      <HudValue v-else-if="widget.type === 'value'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" />
      <HudBar v-else-if="widget.type === 'bar'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" />
      <HudWarning v-else-if="widget.type === 'warning'" :field="widget.field" :info="catalog[widget.field]" :raw="fields[widget.field]" :text="widget.text ?? null" />
      <HudCompass v-else-if="widget.type === 'compass'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" :raw="fields[widget.field]" />
      <HudLog v-else-if="widget.type === 'log'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" :max="widget.max ?? 5" />
    </template>
  </div>
</template>

<script setup>
import './hud.css'
import HudValue from './HudValue.vue'
import HudBar from './HudBar.vue'
import HudWarning from './HudWarning.vue'
import HudCompass from './HudCompass.vue'
import HudChips from './HudChips.vue'
import HudLog from './HudLog.vue'

defineProps({
  layout: { type: Object, required: true },
  catalog: { type: Object, default: () => ({}) },
  fields: { type: Object, default: () => ({}) },
  display: { type: Object, default: () => ({}) }
})
</script>
