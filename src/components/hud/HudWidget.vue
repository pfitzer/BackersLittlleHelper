<template>
  <div v-if="widget.type === 'column'" class="hud-column-widgets" data-widget="column">
    <HudWidget v-for="(child, index) in widget.widgets" :key="index" :widget="child" :catalog="catalog" :fields="fields" :display="display" :contract="contract" />
  </div>
  <div v-else-if="widget.type === 'row'" class="hud-row-widgets" data-widget="row">
    <HudWidget v-for="(child, index) in widget.widgets" :key="index" :widget="child" :catalog="catalog" :fields="fields" :display="display" :contract="contract" />
  </div>
  <HudChips v-else-if="widget.type === 'chips'" :fields="widget.fields" :infos="catalog" :displays="display" />
  <HudValue v-else-if="widget.type === 'value'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" />
  <HudBar v-else-if="widget.type === 'bar'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" />
  <HudRing v-else-if="widget.type === 'ring'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" />
  <HudBody v-else-if="widget.type === 'body'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" />
  <HudPulse v-else-if="widget.type === 'pulse'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" :raw="fields[widget.field]" />
  <HudThermo v-else-if="widget.type === 'thermo'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" :raw="fields[widget.field]" :min="widget.min ?? null" :max="widget.max ?? null" />
  <HudWarning v-else-if="widget.type === 'warning'" :field="widget.field" :info="catalog[widget.field]" :raw="fields[widget.field]" :text="widget.text ?? null" :invert="widget.invert === true" />
  <HudCompass v-else-if="widget.type === 'compass'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" :raw="fields[widget.field]" />
  <HudLamps v-else-if="widget.type === 'lamps'" :fields="widget.fields" :infos="catalog" :raws="fields" />
  <HudSilhouette v-else-if="widget.type === 'silhouette'" :fields="widget.fields" :infos="catalog" :displays="display" :raws="fields" />
  <HudShield v-else-if="widget.type === 'shield'" :fields="widget.fields" :displays="display" />
  <HudLog v-else-if="widget.type === 'log'" :field="widget.field" :info="catalog[widget.field]" :display="display[widget.field]" :max="widget.max ?? 5" />
  <HudContract v-else-if="widget.type === 'contract'" :contract="contract" />
</template>

<script>
export default { name: 'HudWidget' }
</script>

<script setup>
import HudValue from './HudValue.vue'
import HudBar from './HudBar.vue'
import HudRing from './HudRing.vue'
import HudBody from './HudBody.vue'
import HudPulse from './HudPulse.vue'
import HudThermo from './HudThermo.vue'
import HudWarning from './HudWarning.vue'
import HudCompass from './HudCompass.vue'
import HudChips from './HudChips.vue'
import HudLog from './HudLog.vue'
import HudLamps from './HudLamps.vue'
import HudShield from './HudShield.vue'
import HudSilhouette from './HudSilhouette.vue'
import HudContract from './HudContract.vue'

defineProps({
  widget: { type: Object, required: true },
  catalog: { type: Object, default: () => ({}) },
  fields: { type: Object, default: () => ({}) },
  display: { type: Object, default: () => ({}) },
  contract: { type: Object, default: null }
})
</script>
