import { ref } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { BaseDirectory, exists, readTextFile, writeTextFile, mkdir } from '@tauri-apps/plugin-fs'

const LAYOUT_FILE = 'huds.json'
const SAVE_DELAY_MS = 500

/** HUDs the app offers. More are added as the HUD windows are built. */
export const AVAILABLE_HUDS = ['preview', 'flight', 'mining', 'salvage', 'onfoot']

export const EDIT_SHORTCUT = 'Ctrl+Shift+H'

export const DEFAULT_STYLE = { scale: 1, opacity: 1, frame: false, backdrop: 0 }

// Shared state: the layout of every HUD (rect in physical pixels, scale, opacity, open on start)
const layouts = ref({})
const openState = ref({})
const editMode = ref(false)
const error = ref('')
const editShortcut = ref(EDIT_SHORTCUT)

let initPromise = null
let saveTimer = null

function layoutOf(id) {
  return layouts.value[id] ?? {}
}

function styleOf(id) {
  const layout = layoutOf(id)
  return {
    scale: layout.scale ?? DEFAULT_STYLE.scale,
    opacity: layout.opacity ?? DEFAULT_STYLE.opacity,
    frame: layout.frame ?? DEFAULT_STYLE.frame,
    backdrop: layout.backdrop ?? DEFAULT_STYLE.backdrop
  }
}

async function loadLayouts() {
  try {
    if (await exists(LAYOUT_FILE, { baseDir: BaseDirectory.AppData })) {
      const loaded = JSON.parse(await readTextFile(LAYOUT_FILE, { baseDir: BaseDirectory.AppData }))
      if (loaded && typeof loaded === 'object') {
        const { _settings, ...rest } = loaded
        layouts.value = rest
        if (_settings?.editShortcut) editShortcut.value = _settings.editShortcut
      }
    }
  } catch (err) {
    console.error('Error loading HUD layouts:', err)
  }
}

async function saveLayouts() {
  try {
    await mkdir('', { baseDir: BaseDirectory.AppData, recursive: true }).catch(() => {})
    await writeTextFile(LAYOUT_FILE, JSON.stringify({ ...layouts.value, _settings: { editShortcut: editShortcut.value } }, null, 2), { baseDir: BaseDirectory.AppData })
  } catch (err) {
    console.error('Error saving HUD layouts:', err)
  }
}

function scheduleSave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveLayouts, SAVE_DELAY_MS)
}

function updateLayout(id, patch) {
  layouts.value = { ...layouts.value, [id]: { ...layoutOf(id), ...patch } }
  scheduleSave()
}

async function refreshOpenState() {
  const list = await invoke('list_huds')
  openState.value = Object.fromEntries(list.map(hud => [hud.id, hud.open]))
}

async function initOnce() {
  await loadLayouts()
  try {
    await listen('hud://layout', event => {
      // Moves and resizes come from edit mode or from placing the window; remember the last one
      updateLayout(event.payload.id, { rect: event.payload.rect })
    })
    await listen('hud://edit-mode', event => { editMode.value = !!event.payload.enabled })
    await listen('hud://closed', event => { openState.value = { ...openState.value, [event.payload.id]: false } })
    if (editShortcut.value !== EDIT_SHORTCUT) {
      await invoke('set_edit_shortcut', { shortcut: editShortcut.value }).catch(err => { error.value = String(err) })
    }
    await refreshOpenState()
  } catch (err) {
    console.error('Error initialising HUDs:', err)
  }
}

export function useHuds() {
  function init() {
    if (!initPromise) initPromise = initOnce()
    return initPromise
  }

  /** `remember: false` opens a HUD only for now: it is not reopened on the next start. */
  async function open(id, { remember = true } = {}) {
    error.value = ''
    const layout = layoutOf(id)
    const { scale, opacity, frame, backdrop } = styleOf(id)
    try {
      const rect = await invoke('open_hud', { request: { id, rect: layout.rect ?? null, scale, opacity, frame, backdrop } })
      // The backend may have moved the window back onto a monitor
      updateLayout(id, remember ? { rect, enabled: true } : { rect })
      openState.value = { ...openState.value, [id]: true }
    } catch (err) {
      error.value = String(err)
    }
  }

  async function close(id, { remember = true } = {}) {
    error.value = ''
    try {
      await invoke('close_hud', { id })
      if (remember) updateLayout(id, { enabled: false })
      openState.value = { ...openState.value, [id]: false }
    } catch (err) {
      error.value = String(err)
    }
  }

  async function setStyle(id, patch) {
    const before = styleOf(id)
    const style = { ...before, ...patch }
    updateLayout(id, style)
    // The scale changes the whole HUD: the window grows and shrinks with its content
    const rect = layoutOf(id).rect
    if (rect && style.scale !== before.scale) {
      const ratio = style.scale / before.scale
      const resized = { ...rect, width: Math.round(rect.width * ratio), height: Math.round(rect.height * ratio) }
      updateLayout(id, { rect: resized })
      if (openState.value[id]) {
        try {
          const placed = await invoke('open_hud', { request: { id, rect: resized, scale: style.scale, opacity: style.opacity, frame: style.frame, backdrop: style.backdrop } })
          if (placed) updateLayout(id, { rect: placed })
        } catch (err) {
          error.value = String(err)
        }
      }
      return
    }
    if (openState.value[id]) {
      try {
        await invoke('set_hud_style', { id, scale: style.scale, opacity: style.opacity, frame: style.frame, backdrop: style.backdrop })
      } catch (err) {
        error.value = String(err)
      }
    }
  }

  async function setEditMode(enabled) {
    try {
      await invoke('set_hud_edit_mode', { enabled })
      editMode.value = enabled
    } catch (err) {
      error.value = String(err)
    }
  }

  /** Changes the global shortcut for the edit mode. Returns true when it was accepted. */
  async function setEditShortcut(shortcut) {
    error.value = ''
    try {
      await invoke('set_edit_shortcut', { shortcut })
      editShortcut.value = shortcut
      scheduleSave()
      return true
    } catch (err) {
      error.value = String(err)
      return false
    }
  }

  /** Forget the saved position and size; an open HUD goes back to the default place. */
  async function resetLayout(id) {
    const { rect, ...rest } = layoutOf(id)
    void rect
    layouts.value = { ...layouts.value, [id]: rest }
    scheduleSave()
    if (openState.value[id]) await open(id)
  }

  /** Opens the HUDs that were open when the app was closed. */
  async function restore() {
    await init()
    for (const id of AVAILABLE_HUDS) {
      if (layoutOf(id).enabled && !openState.value[id]) await open(id)
    }
  }

  /** Writes pending changes right away (used before the window closes and in tests). */
  async function flush() {
    clearTimeout(saveTimer)
    await saveLayouts()
  }

  return { layouts, openState, editMode, editShortcut, error, init, setEditShortcut, open, close, setStyle, setEditMode, resetLayout, restore, flush, styleOf }
}

/** Test helper: forget the shared state between tests. */
export function resetHudState() {
  clearTimeout(saveTimer)
  initPromise = null
  layouts.value = {}
  openState.value = {}
  editMode.value = false
  editShortcut.value = EDIT_SHORTCUT
  error.value = ''
}
