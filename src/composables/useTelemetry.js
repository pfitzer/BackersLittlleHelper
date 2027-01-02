import { ref, computed } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { BaseDirectory, exists, readTextFile, writeTextFile, mkdir } from '@tauri-apps/plugin-fs'
import { resolveLiveDirectory } from '../utils/gamePath'
import { parseUserCfg } from '../utils/userCfg'

const SETTINGS_FILE = 'settings.json'
const PREFS_FILE = 'telemetry.json'
const DEFAULT_ADDRESS = '127.0.0.1:2942'

/** Fields shown in the live preview. locomotion and operator_mode are always delivered. */
export const PREVIEW_FIELDS = ['locomotion', 'operator_mode', 'veh_name', 'speed', 'alt', 'health']

// The telemetry backend only exists in the Windows build.
export function isTelemetrySupported() {
  return typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent)
}

// Shared state: every component that calls useTelemetry() sees the same connection.
const status = ref({ state: 'disconnected', lastError: null })
const frame = ref(null)
const prefs = ref({ autoConnect: false, privacyAccepted: false })
const gameConfig = ref({ found: false, enabled: false, passphrase: '', port: null, external: false })
const busy = ref(false)
const commandError = ref('')

let initialized = false
let initPromise = null

async function loadPrefs() {
  try {
    if (await exists(PREFS_FILE, { baseDir: BaseDirectory.AppData })) {
      const loaded = JSON.parse(await readTextFile(PREFS_FILE, { baseDir: BaseDirectory.AppData }))
      prefs.value = { ...prefs.value, autoConnect: !!loaded.autoConnect, privacyAccepted: !!loaded.privacyAccepted }
    }
  } catch (error) {
    console.error('Error loading telemetry preferences:', error)
  }
}

async function savePrefs() {
  try {
    await mkdir('', { baseDir: BaseDirectory.AppData, recursive: true }).catch(() => {})
    await writeTextFile(PREFS_FILE, JSON.stringify(prefs.value, null, 2), { baseDir: BaseDirectory.AppData })
  } catch (error) {
    console.error('Error saving telemetry preferences:', error)
  }
}

/**
 * Reads the telemetry variables from the player's USER.cfg. The passphrase is not stored by the
 * app: if the player put it into the USER.cfg, it is read from there every time.
 */
export async function readGameConfig() {
  const empty = { found: false, enabled: false, passphrase: '', port: null, external: false }
  try {
    if (!(await exists(SETTINGS_FILE, { baseDir: BaseDirectory.AppData }))) {
      gameConfig.value = empty
      return gameConfig.value
    }
    const settings = JSON.parse(await readTextFile(SETTINGS_FILE, { baseDir: BaseDirectory.AppData }))
    if (!settings.installationDirectory) {
      gameConfig.value = empty
      return gameConfig.value
    }
    const path = `${resolveLiveDirectory(settings.installationDirectory)}\\USER.cfg`
    if (!(await exists(path))) {
      gameConfig.value = empty
      return gameConfig.value
    }
    const values = parseUserCfg(await readTextFile(path))
    const get = key => values.get(key)?.value ?? ''
    const port = Number(get('grpc.client.server.port'))
    gameConfig.value = {
      found: true,
      enabled: get('server.game.telemetry.enabled') === '1',
      passphrase: get('server.game.telemetry.passphrase'),
      port: Number.isInteger(port) && port > 0 ? port : null,
      external: get('grpc.client.server.external') === '1'
    }
  } catch (error) {
    console.error('Error reading USER.cfg for telemetry:', error)
    gameConfig.value = empty
  }
  return gameConfig.value
}

async function registerListeners() {
  await listen('telemetry://status', event => { status.value = event.payload })
  await listen('telemetry://frame', event => { frame.value = event.payload })
}

async function initOnce() {
  await loadPrefs()
  await readGameConfig()
  try {
    await registerListeners()
    status.value = await invoke('telemetry_status')
    await invoke('telemetry_set_fields', { fields: PREVIEW_FIELDS })
  } catch (error) {
    console.error('Error initialising telemetry:', error)
  }
  initialized = true
}

export function useTelemetry() {
  const connected = computed(() => status.value.state === 'connected')
  const defaultAddress = computed(() =>
    gameConfig.value.port ? `127.0.0.1:${gameConfig.value.port}` : DEFAULT_ADDRESS
  )

  function init() {
    if (!initPromise) initPromise = initOnce()
    return initPromise
  }

  async function connect({ passphrase, address } = {}) {
    busy.value = true
    commandError.value = ''
    frame.value = null
    try {
      await invoke('telemetry_connect', {
        passphrase: (passphrase ?? '').trim() || null,
        addr: (address ?? '').trim() || null
      })
    } catch (error) {
      commandError.value = String(error)
    } finally {
      busy.value = false
    }
  }

  async function disconnect() {
    commandError.value = ''
    try {
      await invoke('telemetry_disconnect')
      frame.value = null
    } catch (error) {
      commandError.value = String(error)
    }
  }

  /** Connects on start if the player enabled it and accepted the privacy notice. */
  async function autoConnect() {
    await init()
    if (!prefs.value.autoConnect || !prefs.value.privacyAccepted) return false
    if (status.value.state !== 'disconnected') return false
    await connect({ passphrase: gameConfig.value.passphrase, address: defaultAddress.value })
    return true
  }

  async function setAutoConnect(value) {
    prefs.value = { ...prefs.value, autoConnect: !!value }
    await savePrefs()
  }

  async function acceptPrivacy() {
    prefs.value = { ...prefs.value, privacyAccepted: true }
    await savePrefs()
  }

  return {
    status,
    frame,
    prefs,
    gameConfig,
    busy,
    commandError,
    connected,
    defaultAddress,
    init,
    connect,
    disconnect,
    autoConnect,
    setAutoConnect,
    acceptPrivacy,
    readGameConfig
  }
}

/** Test helper: forget the shared state between tests. */
export function resetTelemetryState() {
  initialized = false
  initPromise = null
  status.value = { state: 'disconnected', lastError: null }
  frame.value = null
  prefs.value = { autoConnect: false, privacyAccepted: false }
  gameConfig.value = { found: false, enabled: false, passphrase: '', port: null, external: false }
  busy.value = false
  commandError.value = ''
}

export function isTelemetryInitialized() {
  return initialized
}
