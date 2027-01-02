import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }))
vi.mock('@tauri-apps/plugin-fs', () => ({
  BaseDirectory: { AppData: 0 },
  exists: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
  mkdir: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { exists, readTextFile, writeTextFile, mkdir } from '@tauri-apps/plugin-fs'
import { useHuds, resetHudState, AVAILABLE_HUDS } from '../useHuds'

let listeners
let files

const RECT = { x: 100, y: 200, width: 420, height: 240 }

function savedLayouts() {
  return JSON.parse(writeTextFile.mock.calls.at(-1)[1])
}

describe('useHuds', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    resetHudState()
    listeners = {}
    files = {}
    listen.mockImplementation(async (name, handler) => { listeners[name] = handler; return () => {} })
    exists.mockImplementation(async path => path in files)
    readTextFile.mockImplementation(async path => files[path])
    writeTextFile.mockResolvedValue()
    mkdir.mockResolvedValue()
    invoke.mockImplementation(async command => {
      if (command === 'list_huds') return [{ id: 'preview', open: false }]
      if (command === 'open_hud') return RECT
      return undefined
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('offers the preview HUD', () => {
    expect(AVAILABLE_HUDS).toContain('preview')
  })

  it('opens a HUD with the saved layout and remembers the position the backend used', async () => {
    files['huds.json'] = JSON.stringify({ preview: { rect: { x: 5, y: 6, width: 300, height: 200 }, scale: 1.5, opacity: 0.8, frame: false, backdrop: 0 } })
    const huds = useHuds()
    await huds.init()

    await huds.open('preview')

    expect(invoke).toHaveBeenCalledWith('open_hud', {
      request: { id: 'preview', rect: { x: 5, y: 6, width: 300, height: 200 }, scale: 1.5, opacity: 0.8, frame: false, backdrop: 0 }
    })
    // The backend answered with a different rect (for example moved back onto a monitor)
    expect(huds.layouts.value.preview.rect).toEqual(RECT)
    expect(huds.layouts.value.preview.enabled).toBe(true)
    expect(huds.openState.value.preview).toBe(true)
  })

  it('opens a new HUD without a position so the backend picks the default', async () => {
    const huds = useHuds()
    await huds.init()

    await huds.open('preview')

    expect(invoke).toHaveBeenCalledWith('open_hud', { request: { id: 'preview', rect: null, scale: 1, opacity: 1, frame: false, backdrop: 0 } })
  })

  it('saves moves and resizes reported by the backend, debounced', async () => {
    const huds = useHuds()
    await huds.init()

    listeners['hud://layout']({ payload: { id: 'preview', rect: { x: 1, y: 2, width: 300, height: 200 } } })
    listeners['hud://layout']({ payload: { id: 'preview', rect: { x: 3, y: 4, width: 310, height: 210 } } })
    expect(writeTextFile).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(600)

    expect(writeTextFile).toHaveBeenCalledTimes(1)
    expect(savedLayouts().preview.rect).toEqual({ x: 3, y: 4, width: 310, height: 210 })
  })

  it('stores scale and opacity and applies them to an open HUD', async () => {
    const huds = useHuds()
    await huds.init()
    await huds.open('preview')

    await huds.setStyle('preview', { scale: 2 })
    await huds.setStyle('preview', { opacity: 0.5 })

    expect(invoke).toHaveBeenLastCalledWith('set_hud_style', { id: 'preview', scale: 2, opacity: 0.5, frame: false, backdrop: 0 })
    await huds.flush()
    expect(savedLayouts().preview).toMatchObject({ scale: 2, opacity: 0.5 })
  })

  it('resizes the window with the scale, so the whole HUD grows and shrinks', async () => {
    files['huds.json'] = JSON.stringify({ preview: { rect: { x: 5, y: 6, width: 400, height: 200 }, scale: 1 } })
    invoke.mockImplementation(async (command, args) => (command === 'open_hud' ? args.request.rect : undefined))
    const huds = useHuds()
    await huds.init()
    await huds.open('preview')

    await huds.setStyle('preview', { scale: 1.5 })

    expect(invoke).toHaveBeenLastCalledWith('open_hud', {
      request: { id: 'preview', rect: { x: 5, y: 6, width: 600, height: 300 }, scale: 1.5, opacity: 1, frame: false, backdrop: 0 }
    })
    await huds.setStyle('preview', { scale: 0.75 })
    await huds.flush()
    expect(savedLayouts().preview.rect).toEqual({ x: 5, y: 6, width: 300, height: 150 })
  })

  it('also resizes the saved window of a closed HUD when the scale changes', async () => {
    files['huds.json'] = JSON.stringify({ preview: { rect: { x: 5, y: 6, width: 400, height: 200 }, scale: 1 } })
    const huds = useHuds()
    await huds.init()

    await huds.setStyle('preview', { scale: 2 })

    expect(invoke).not.toHaveBeenCalledWith('open_hud', expect.anything())
    await huds.flush()
    expect(savedLayouts().preview.rect).toEqual({ x: 5, y: 6, width: 800, height: 400 })
  })

  it('stores the frame setting, off by default, and sends it to the backend', async () => {
    const huds = useHuds()
    await huds.init()
    expect(huds.styleOf('preview').frame).toBe(false)
    await huds.open('preview')

    await huds.setStyle('preview', { frame: true })

    expect(invoke).toHaveBeenLastCalledWith('set_hud_style', { id: 'preview', scale: 1, opacity: 1, frame: true, backdrop: 0 })
    await huds.flush()
    expect(savedLayouts().preview).toMatchObject({ frame: true })
  })

  it('stores the dark background, off by default, and sends it to the backend', async () => {
    const huds = useHuds()
    await huds.init()
    expect(huds.styleOf('preview').backdrop).toBe(0)
    await huds.open('preview')

    await huds.setStyle('preview', { backdrop: 0.6 })

    expect(invoke).toHaveBeenLastCalledWith('set_hud_style', { id: 'preview', scale: 1, opacity: 1, frame: false, backdrop: 0.6 })
    await huds.flush()
    expect(savedLayouts().preview).toMatchObject({ backdrop: 0.6 })
  })

  it('does not call the backend for the style of a closed HUD', async () => {
    const huds = useHuds()
    await huds.init()

    await huds.setStyle('preview', { scale: 2 })

    expect(invoke).not.toHaveBeenCalledWith('set_hud_style', expect.anything())
    expect(huds.styleOf('preview')).toEqual({ scale: 2, opacity: 1, frame: false, backdrop: 0 })
  })

  it('restores only the HUDs that were open before', async () => {
    files['huds.json'] = JSON.stringify({ preview: { enabled: true, rect: RECT } })
    await useHuds().restore()
    expect(invoke).toHaveBeenCalledWith('open_hud', expect.anything())

    invoke.mockClear()
    resetHudState()
    files['huds.json'] = JSON.stringify({ preview: { enabled: false, rect: RECT } })
    await useHuds().restore()
    expect(invoke).not.toHaveBeenCalledWith('open_hud', expect.anything())
  })

  it('remembers that a HUD was closed by the user, but not when its window disappears', async () => {
    const huds = useHuds()
    await huds.init()
    await huds.open('preview')

    listeners['hud://closed']({ payload: { id: 'preview' } })
    expect(huds.openState.value.preview).toBe(false)
    expect(huds.layouts.value.preview.enabled).toBe(true)

    await huds.open('preview')
    await huds.close('preview')
    expect(huds.layouts.value.preview.enabled).toBe(false)
  })

  it('resets the saved position and reopens an open HUD at the default place', async () => {
    const huds = useHuds()
    await huds.init()
    await huds.open('preview')
    invoke.mockClear()

    await huds.resetLayout('preview')

    expect(huds.layouts.value.preview.rect).toEqual(RECT) // the backend's default, saved again by open()
    expect(invoke).toHaveBeenCalledWith('open_hud', { request: { id: 'preview', rect: null, scale: 1, opacity: 1, frame: false, backdrop: 0 } })
  })

  it('tracks the edit mode from the shortcut and from the button', async () => {
    const huds = useHuds()
    await huds.init()

    listeners['hud://edit-mode']({ payload: { enabled: true } })
    expect(huds.editMode.value).toBe(true)

    await huds.setEditMode(false)
    expect(invoke).toHaveBeenCalledWith('set_hud_edit_mode', { enabled: false })
    expect(huds.editMode.value).toBe(false)
  })

  it('shows backend errors', async () => {
    invoke.mockImplementation(async command => {
      if (command === 'open_hud') throw 'unknown HUD `x`'
      return []
    })
    const huds = useHuds()
    await huds.init()

    await huds.open('preview')

    expect(huds.error.value).toBe('unknown HUD `x`')
    expect(huds.openState.value.preview).not.toBe(true)
  })

  it('changes and saves the edit shortcut, and restores it on start', async () => {
    const huds = useHuds()
    await huds.init()

    expect(await huds.setEditShortcut('Ctrl+Alt+F9')).toBe(true)
    expect(invoke).toHaveBeenCalledWith('set_edit_shortcut', { shortcut: 'Ctrl+Alt+F9' })
    await huds.flush()
    expect(savedLayouts()._settings).toEqual({ editShortcut: 'Ctrl+Alt+F9' })

    files['huds.json'] = JSON.stringify({ _settings: { editShortcut: 'Alt+Shift+K' } })
    resetHudState()
    invoke.mockClear()
    const again = useHuds()
    await again.init()
    expect(invoke).toHaveBeenCalledWith('set_edit_shortcut', { shortcut: 'Alt+Shift+K' })
    expect(again.editShortcut.value).toBe('Alt+Shift+K')
    expect(again.layouts.value._settings).toBeUndefined()
  })

  it('keeps the old shortcut and shows the error when the new one is refused', async () => {
    invoke.mockImplementation(async command => {
      if (command === 'set_edit_shortcut') throw 'already registered'
      return []
    })
    const huds = useHuds()
    await huds.init()

    expect(await huds.setEditShortcut('Ctrl+Alt+F9')).toBe(false)
    expect(huds.editShortcut.value).toBe('Ctrl+Shift+H')
    expect(huds.error.value).toBe('already registered')
  })
})
