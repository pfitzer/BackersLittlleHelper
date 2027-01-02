import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import i18n from '../../i18n'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }))
vi.mock('@tauri-apps/plugin-fs', () => ({
  BaseDirectory: { AppData: 0 },
  exists: vi.fn(),
  readTextFile: vi.fn()
}))

import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { exists } from '@tauri-apps/plugin-fs'
import HudShell from '../HudShell.vue'

let listeners
let status

const CATALOG = [
  { id: 'speed', label: 'SPEED', unit: 'm/s', kind: 'scalar', low: [null, null, null], high: [null, null, null], states: [] },
  { id: 'health', label: 'HEALTH', unit: '%', kind: 'ratio', low: [50, 20, null], high: [null, null, null], states: [] }
]

async function mountHud(hudId = 'preview', state = { scale: 1, opacity: 1, editMode: false }) {
  invoke.mockImplementation(async (command) => {
    if (command === 'hud_state') return state
    if (command === 'telemetry_field_catalog') return CATALOG
    if (command === 'telemetry_status') return { state: status }
    return undefined
  })
  const wrapper = mount(HudShell, { props: { hudId, mock: false }, global: { plugins: [i18n] } })
  await flushPromises()
  return wrapper
}

describe('HudShell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listeners = {}
    status = 'connected'
    exists.mockResolvedValue(false) // no saved layout: the default one
    listen.mockImplementation(async (name, handler) => { listeners[name] = handler; return () => {} })
  })

  it('loads its state from the backend and applies scale and opacity', async () => {
    const wrapper = await mountHud('preview', { scale: 2, opacity: 0.5, editMode: false })

    expect(invoke).toHaveBeenCalledWith('hud_state', { id: 'preview' })
    const style = wrapper.find('.hud-content').attributes('style')
    expect(style).toContain('scale(2)')
    expect(style).toContain('opacity: 0.5')
    expect(style).toContain('width: 50%')
  })

  it('subscribes to the fields of its layout under its own name', async () => {
    await mountHud()

    const call = invoke.mock.calls.find(([command]) => command === 'telemetry_subscribe')
    expect(call[1].owner).toBe('hud-preview')
    expect(call[1].fields).toEqual(expect.arrayContaining(['speed', 'health', 'heading', 'locomotion']))
  })

  it('shows the drag area only in edit mode', async () => {
    const wrapper = await mountHud()
    expect(wrapper.find('.hud-drag').exists()).toBe(false)

    listeners['hud://edit-mode']({ payload: { enabled: true } })
    await flushPromises()

    expect(wrapper.find('.hud-drag').exists()).toBe(true)
    expect(wrapper.find('.hud-drag').attributes('data-tauri-drag-region')).toBeDefined()
  })

  it('starts in edit mode when the backend says so', async () => {
    const wrapper = await mountHud('preview', { scale: 1, opacity: 1, editMode: true })

    expect(wrapper.find('.hud-drag').exists()).toBe(true)
  })

  it('shows no frame and no title by default, but both when the style asks for it', async () => {
    const wrapper = await mountHud()

    expect(wrapper.find('.hud-frame').classes()).toContain('frameless')
    expect(wrapper.find('.hud-title').exists()).toBe(false)

    listeners['hud://style']({ payload: { id: 'preview', scale: 1, opacity: 1, frame: true } })
    await flushPromises()

    expect(wrapper.find('.hud-frame').classes()).not.toContain('frameless')
    expect(wrapper.find('.hud-title').exists()).toBe(true)
  })

  it('puts a dark box without border behind the widgets when a backdrop is set and there is no frame', async () => {
    const wrapper = await mountHud('preview', { scale: 1, opacity: 1, frame: false, backdrop: 0.6, editMode: false })

    expect(wrapper.find('.hud-panel').attributes('style')).toContain('rgba(0, 11, 17, 0.6)')

    listeners['hud://style']({ payload: { id: 'preview', scale: 1, opacity: 1, frame: true, backdrop: 0.6 } })
    await flushPromises()

    expect(wrapper.find('.hud-panel').attributes('style') ?? '').not.toContain('rgba')
  })

  it('always shows the frame while editing, so the window area is visible', async () => {
    const wrapper = await mountHud('preview', { scale: 1, opacity: 1, frame: false, editMode: true })

    expect(wrapper.find('.hud-frame').classes()).not.toContain('frameless')
    expect(wrapper.find('.hud-title').exists()).toBe(true)
  })

  it('asks for a bigger window when the content does not fit, and never for a smaller one', async () => {
    const wrapper = await mountHud()
    const panel = wrapper.find('.hud-panel').element
    panel.getBoundingClientRect = () => ({ right: window.innerWidth + 200, bottom: 50 })
    invoke.mockClear()

    await wrapper.vm.fitToContent()

    expect(invoke).toHaveBeenCalledWith('resize_hud', expect.objectContaining({ id: 'preview', width: expect.any(Number), height: window.innerHeight }))
    const { width } = invoke.mock.calls.find(call => call[0] === 'resize_hud')[1]
    expect(width).toBeGreaterThanOrEqual(window.innerWidth + 208)

    invoke.mockClear()
    panel.getBoundingClientRect = () => ({ right: 100, bottom: 50 })
    await wrapper.vm.fitToContent()
    expect(invoke).not.toHaveBeenCalledWith('resize_hud', expect.anything())
  })

  it('only reacts to style updates for its own HUD', async () => {
    const wrapper = await mountHud()

    listeners['hud://style']({ payload: { id: 'flight', scale: 3, opacity: 0.2 } })
    listeners['hud://style']({ payload: { id: 'preview', scale: 1.5, opacity: 0.7 } })
    await flushPromises()

    expect(wrapper.vm.style).toEqual({ scale: 1.5, opacity: 0.7, frame: false, backdrop: 0 })
  })

  it('shows the catalog text and the level from the frames', async () => {
    const wrapper = await mountHud()

    listeners['telemetry://frame']({
      payload: {
        fields: { speed: 12.3, health: 18 },
        display: { speed: { text: '12.3 m/s', level: null, ratio: null }, health: { text: '18 %', level: 'danger', ratio: 0.18 } }
      }
    })
    await flushPromises()

    const speed = wrapper.findAll('[data-widget="value"]').find(widget => widget.text().includes('SPEED'))
    const health = wrapper.findAll('[data-widget="bar"]').find(widget => widget.text().includes('HEALTH'))
    expect(speed.find('[data-part="text"]').text()).toBe('12.3 m/s')
    expect(health.classes()).toContain('hud-level-danger')
    expect(health.find('[data-part="fill"]').attributes('style')).toContain('width: 18%')
  })

  it('shows dashes while no data has arrived', async () => {
    const wrapper = await mountHud()

    expect(wrapper.find('[data-widget="value"] [data-part="text"]').text()).toBe('—')
  })

  it('tells that it waits for the game while not connected', async () => {
    status = 'disconnected'
    const wrapper = await mountHud()
    expect(wrapper.find('[data-testid="offline"]').exists()).toBe(true)

    listeners['telemetry://status']({ payload: { state: 'connected' } })
    await flushPromises()
    expect(wrapper.find('[data-testid="offline"]').exists()).toBe(false)
  })

  it('shows a placeholder for HUDs that are not built yet and does not subscribe', async () => {
    const wrapper = await mountHud('unknown')

    expect(wrapper.find('[data-testid="not-available"]').exists()).toBe(true)
    expect(invoke).not.toHaveBeenCalledWith('telemetry_subscribe', expect.anything())
  })

  it('unsubscribes when it goes away', async () => {
    const wrapper = await mountHud()

    wrapper.unmount()

    expect(invoke).toHaveBeenCalledWith('telemetry_unsubscribe', { owner: 'hud-preview' })
  })
})
