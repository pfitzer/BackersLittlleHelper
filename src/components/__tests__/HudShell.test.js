import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import i18n from '../../i18n'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }))

import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import HudShell from '../HudShell.vue'

let listeners

async function mountHud(hudId = 'preview', state = { scale: 1, opacity: 1, editMode: false }) {
  invoke.mockResolvedValue(state)
  const wrapper = mount(HudShell, { props: { hudId }, global: { plugins: [i18n] } })
  await flushPromises()
  return wrapper
}

describe('HudShell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listeners = {}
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

  it('only reacts to style updates for its own HUD', async () => {
    const wrapper = await mountHud()

    listeners['hud://style']({ payload: { id: 'flight', scale: 3, opacity: 0.2 } })
    listeners['hud://style']({ payload: { id: 'preview', scale: 1.5, opacity: 0.7 } })
    await flushPromises()

    expect(wrapper.vm.style).toEqual({ scale: 1.5, opacity: 0.7 })
  })

  it('shows telemetry values and a dash for missing data', async () => {
    const wrapper = await mountHud()

    listeners['telemetry://frame']({ payload: { fields: { locomotion: { ordinal: 1, name: 'ON_FOOT' }, speed: 12.34, alt: null } } })
    await flushPromises()

    expect(wrapper.find('[data-field="locomotion"]').text()).toBe('ON_FOOT')
    expect(wrapper.find('[data-field="speed"]').text()).toBe('12.3')
    expect(wrapper.find('[data-field="alt"]').text()).toBe('—')
  })

  it('shows a placeholder for HUDs that are not built yet', async () => {
    const wrapper = await mountHud('flight')

    expect(wrapper.find('[data-testid="not-available"]').exists()).toBe(true)
  })
})
