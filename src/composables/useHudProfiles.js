import { ref, computed } from 'vue'
import { BaseDirectory, exists, readTextFile, writeTextFile, mkdir } from '@tauri-apps/plugin-fs'
import { useTelemetry } from './useTelemetry'
import { useHuds, AVAILABLE_HUDS } from './useHuds'
import {
  PROFILES,
  DEFAULT_MAPPING,
  DEFAULT_DWELL_MS,
  detectProfile,
  signalFromFrame,
  createProfileDetector
} from '../utils/hudProfiles'

const SETTINGS_FILE = 'hud-auto.json'
const TICK_MS = 250

const DEFAULTS = () => ({
  auto: false,
  dwellMs: DEFAULT_DWELL_MS,
  forced: null, // a profile the player forces, or null for automatic detection
  pinned: [], // HUDs that are visible in every profile while automatic mode is on
  mapping: Object.fromEntries(Object.entries(DEFAULT_MAPPING).map(([profile, ids]) => [profile, [...ids]]))
})

// Shared state
const settings = ref(DEFAULTS())
const profile = ref(null) // the stable profile the HUD windows follow
const detected = ref(null) // what the telemetry says right now, before the dwell time

const detector = createProfileDetector()
// HUD windows that automatic mode opened, so it only closes those again
const autoOpened = new Set()

let initPromise = null
let timer = null
let saveTimer = null

export function normalizeSettings(saved) {
  const base = DEFAULTS()
  if (!saved || typeof saved !== 'object') return base
  const ids = list => (Array.isArray(list) ? list.filter(id => typeof id === 'string') : [])
  const mapping = { ...base.mapping }
  for (const name of PROFILES) {
    if (saved.mapping && Array.isArray(saved.mapping[name])) mapping[name] = ids(saved.mapping[name])
  }
  const dwell = Number(saved.dwellMs)
  return {
    auto: saved.auto === true,
    dwellMs: Number.isFinite(dwell) ? Math.min(Math.max(dwell, 0), 10000) : base.dwellMs,
    forced: PROFILES.includes(saved.forced) ? saved.forced : null,
    pinned: ids(saved.pinned),
    mapping
  }
}

async function load() {
  try {
    if (await exists(SETTINGS_FILE, { baseDir: BaseDirectory.AppData })) {
      const saved = JSON.parse(await readTextFile(SETTINGS_FILE, { baseDir: BaseDirectory.AppData }))
      settings.value = normalizeSettings(saved)
    }
  } catch (error) {
    console.error('Error loading HUD profile settings:', error)
  }
  detector.setDwell(settings.value.dwellMs)
}

async function save() {
  try {
    await mkdir('', { baseDir: BaseDirectory.AppData, recursive: true }).catch(() => {})
    await writeTextFile(SETTINGS_FILE, JSON.stringify(settings.value, null, 2), { baseDir: BaseDirectory.AppData })
  } catch (error) {
    console.error('Error saving HUD profile settings:', error)
  }
}

function change(patch) {
  settings.value = { ...settings.value, ...patch }
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 500)
}

/** The HUDs that automatic mode manages: those in a mapping or pinned. Others stay manual. */
export function managedHuds(config, available = AVAILABLE_HUDS) {
  const mapped = new Set([...Object.values(config.mapping).flat(), ...config.pinned])
  return available.filter(id => mapped.has(id))
}

/** The HUDs that should be visible for a profile. Nothing when there is no profile. */
export function desiredHuds(config, current, available = AVAILABLE_HUDS) {
  if (!current) return new Set()
  return new Set([...(config.mapping[current] ?? []), ...config.pinned].filter(id => available.includes(id)))
}

export function useHudProfiles() {
  const telemetry = useTelemetry()
  const huds = useHuds()

  async function init() {
    if (!initPromise) initPromise = load()
    return initPromise
  }

  /** Opens and closes the HUD windows for the current profile (automatic mode only). */
  async function apply() {
    const config = settings.value
    if (!config.auto) return
    const wanted = desiredHuds(config, profile.value)
    for (const id of managedHuds(config)) {
      const open = !!huds.openState.value[id]
      if (wanted.has(id) && !open) {
        await huds.open(id, { remember: false })
        autoOpened.add(id)
      } else if (!wanted.has(id) && open && autoOpened.has(id)) {
        await huds.close(id, { remember: false })
        autoOpened.delete(id)
      }
    }
  }

  /** One step of the detection: reads the telemetry, updates the profile, applies it. */
  async function tick(now = Date.now()) {
    const signal = signalFromFrame(telemetry.frame.value, telemetry.connected.value)
    detected.value = detectProfile(signal)
    const forced = settings.value.forced
    const next = forced ? detector.force(forced, now) : detector.update(detected.value, now)
    if (next !== profile.value) profile.value = next
    await apply()
  }

  async function start() {
    await init()
    await huds.init()
    stop()
    timer = setInterval(() => { tick().catch(error => console.error('HUD profile error:', error)) }, TICK_MS)
  }

  function stop() {
    clearInterval(timer)
    timer = null
  }

  async function closeAutoOpened() {
    for (const id of [...autoOpened]) {
      await huds.close(id, { remember: false })
      autoOpened.delete(id)
    }
  }

  async function setAuto(value) {
    change({ auto: !!value })
    if (!value) await closeAutoOpened()
    else await tick()
  }

  async function setForced(value) {
    change({ forced: PROFILES.includes(value) ? value : null })
    await tick()
  }

  function setDwell(ms) {
    const dwell = Math.min(Math.max(Number(ms) || 0, 0), 10000)
    detector.setDwell(dwell)
    change({ dwellMs: dwell })
  }

  async function setMapped(profileName, id, on) {
    const list = new Set(settings.value.mapping[profileName] ?? [])
    if (on) list.add(id)
    else list.delete(id)
    change({ mapping: { ...settings.value.mapping, [profileName]: [...list] } })
    await tick()
  }

  async function setPinned(id, on) {
    const list = new Set(settings.value.pinned)
    if (on) list.add(id)
    else list.delete(id)
    change({ pinned: [...list] })
    await tick()
  }

  /** Writes pending changes right away. */
  async function flush() {
    clearTimeout(saveTimer)
    await save()
  }

  return {
    settings,
    profile: computed(() => profile.value),
    detected: computed(() => detected.value),
    init,
    start,
    stop,
    tick,
    setAuto,
    setForced,
    setDwell,
    setMapped,
    setPinned,
    flush
  }
}

/** Test helper: forget the shared state between tests. */
export function resetProfileState() {
  clearInterval(timer)
  clearTimeout(saveTimer)
  timer = null
  initPromise = null
  settings.value = DEFAULTS()
  profile.value = null
  detected.value = null
  detector.force(null, 0)
  detector.setDwell(DEFAULT_DWELL_MS)
  autoOpened.clear()
}
