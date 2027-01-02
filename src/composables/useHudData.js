import { ref, computed } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { MOCK_CATALOG, mockFrame } from '../utils/telemetryMock'

const MOCK_INTERVAL_MS = 200

export function isTauri() {
  return typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__
}

/**
 * Live data for one HUD window: the field catalog (labels, units, limits) and the newest frame
 * (`fields` with raw values, `display` with the SDK's text, warning level and fill ratio).
 *
 * `owner` names the window for the backend, which sends the union of the fields all windows
 * asked for. Without Tauri (browser dev server) a fake source is used, or `mock: true`.
 */
export function useHudData(owner, { mock = !isTauri() } = {}) {
  const catalog = ref({})
  const fields = ref({})
  const display = ref({})
  const contract = ref(null)
  const connected = ref(false)

  const stops = []
  let timer = null

  const infoOf = id => catalog.value[id] ?? null
  const displayOf = id => display.value[id] ?? null
  const rawOf = id => fields.value[id] ?? null

  function applyFrame(payload) {
    fields.value = payload.fields ?? {}
    display.value = payload.display ?? {}
    contract.value = payload.contract ?? null
  }

  async function start(fieldIds) {
    stop()
    if (mock) {
      catalog.value = Object.fromEntries(MOCK_CATALOG.map(info => [info.id, info]))
      const began = Date.now()
      const tick = () => applyFrame(mockFrame((Date.now() - began) / 1000, fieldIds, Date.now()))
      tick()
      connected.value = true
      timer = setInterval(tick, MOCK_INTERVAL_MS)
      return
    }
    const list = await invoke('telemetry_field_catalog')
    catalog.value = Object.fromEntries(list.map(info => [info.id, info]))
    await invoke('telemetry_subscribe', { owner, fields: fieldIds })
    stops.push(
      await listen('telemetry://frame', event => applyFrame(event.payload)),
      await listen('telemetry://status', event => { connected.value = event.payload.state === 'connected' })
    )
    const status = await invoke('telemetry_status')
    connected.value = status?.state === 'connected'
  }

  function stop() {
    clearInterval(timer)
    timer = null
    stops.splice(0).forEach(unlisten => unlisten())
  }

  /** Called when the window goes away; the backend also forgets the window by itself. */
  async function dispose() {
    stop()
    if (!mock) await invoke('telemetry_unsubscribe', { owner }).catch(() => {})
  }

  return { catalog, fields, display, contract, connected: computed(() => connected.value), infoOf, displayOf, rawOf, start, stop, dispose }
}
