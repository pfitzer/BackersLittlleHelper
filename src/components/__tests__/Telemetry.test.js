import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import i18n from '../../i18n'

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
import { resetTelemetryState } from '../../composables/useTelemetry'
import { resetHudState } from '../../composables/useHuds'
import { resetProfileState } from '../../composables/useHudProfiles'
import Telemetry from '../Telemetry.vue'

const CFG_PATH = 'C:\\RSI\\StarCitizen\\LIVE\\USER.cfg'
let listeners
let files

async function mountView({ prefs, cfg = '' } = {}) {
  files = {
    'settings.json': JSON.stringify({ installationDirectory: 'C:\\RSI' }),
    [CFG_PATH]: cfg,
    ...(prefs ? { 'telemetry.json': JSON.stringify(prefs) } : {})
  }
  const wrapper = mount(Telemetry, { global: { plugins: [i18n] } })
  await flushPromises()
  return wrapper
}

describe('Telemetry view', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetTelemetryState()
    resetHudState()
    resetProfileState()
    listeners = {}
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })
    listen.mockImplementation(async (name, handler) => { listeners[name] = handler; return () => {} })
    exists.mockImplementation(async path => path in files)
    readTextFile.mockImplementation(async path => files[path])
    writeTextFile.mockResolvedValue()
    mkdir.mockResolvedValue()
    invoke.mockImplementation(async command => {
      if (command === 'telemetry_status') return { state: 'disconnected', lastError: null }
      if (command === 'list_huds') return []
      return undefined
    })
  })

  it('shows the privacy notice first and nothing else until it is accepted', async () => {
    const wrapper = await mountView()

    expect(wrapper.find('[data-section="privacy"]').exists()).toBe(true)
    expect(wrapper.find('[data-section="connection"]').exists()).toBe(false)

    await wrapper.find('[data-action="accept-privacy"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-section="privacy"]').exists()).toBe(false)
    expect(wrapper.find('[data-section="connection"]').exists()).toBe(true)
    expect(JSON.parse(writeTextFile.mock.calls.at(-1)[1]).privacyAccepted).toBe(true)
  })

  it('prefills passphrase and address from the USER.cfg', async () => {
    const wrapper = await mountView({
      prefs: { privacyAccepted: true },
      cfg: 'server.game.telemetry.passphrase = fromcfg\ngrpc.client.server.port = 2950\n'
    })

    expect(wrapper.vm.passphrase).toBe('fromcfg')
    expect(wrapper.vm.address).toBe('127.0.0.1:2950')
    expect(wrapper.find('[data-testid="passphrase-hint"]').text()).toContain(i18n.global.t('telemetry.connection.passphraseFromCfg'))
  })

  it('connects with the entered values', async () => {
    const wrapper = await mountView({ prefs: { privacyAccepted: true } })
    wrapper.vm.passphrase = 'typed'

    await wrapper.find('[data-action="connect"]').trigger('click')

    expect(invoke).toHaveBeenCalledWith('telemetry_connect', { passphrase: 'typed', addr: '127.0.0.1:2942' })
  })

  it('warns about external access in the USER.cfg', async () => {
    const wrapper = await mountView({ prefs: { privacyAccepted: true }, cfg: 'grpc.client.server.external = 1\n' })

    expect(wrapper.find('[data-testid="external-warning"]').exists()).toBe(true)
  })

  it('explains a refused passphrase and an unreachable game', async () => {
    const wrapper = await mountView({ prefs: { privacyAccepted: true } })

    listeners['telemetry://status']({ payload: { state: 'rejected', lastError: 'x' } })
    await flushPromises()
    expect(wrapper.find('[data-testid="error"]').text()).toBe(i18n.global.t('telemetry.errors.rejected'))

    listeners['telemetry://status']({ payload: { state: 'disconnected', lastError: 'connection refused' } })
    await flushPromises()
    expect(wrapper.find('[data-testid="error"]').text()).toContain(i18n.global.t('telemetry.errors.unreachable'))
    expect(wrapper.find('[data-testid="error"]').text()).toContain('connection refused')
  })

  it('shows live data once connected', async () => {
    const wrapper = await mountView({ prefs: { privacyAccepted: true } })

    listeners['telemetry://status']({ payload: { state: 'connected', lastError: null } })
    listeners['telemetry://frame']({ payload: { sequence: 1, fields: {
      locomotion: { ordinal: 1, name: 'ON_FOOT' }, speed: 123.456, alt: null, health: { current: 80, max: 100 }
    } } })
    await flushPromises()

    expect(wrapper.find('[data-field="locomotion"]').text()).toBe('ON_FOOT')
    expect(wrapper.find('[data-field="speed"]').text()).toBe('123.5')
    expect(wrapper.find('[data-field="alt"]').text()).toBe('—')
    expect(wrapper.find('[data-field="health"]').text()).toBe('80 / 100')
  })

  it('is disabled outside Windows', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' })

    const wrapper = await mountView()

    expect(wrapper.text()).toContain(i18n.global.t('telemetry.unsupported'))
    expect(listen).not.toHaveBeenCalled()
  })

  it('opens a HUD and toggles the edit mode from the HUD card', async () => {
    invoke.mockImplementation(async command => {
      if (command === 'telemetry_status') return { state: 'disconnected', lastError: null }
      if (command === 'list_huds') return [{ id: 'preview', open: false }]
      if (command === 'open_hud') return { x: 40, y: 40, width: 420, height: 240 }
      return undefined
    })
    const wrapper = await mountView({ prefs: { privacyAccepted: true } })

    await wrapper.find('[data-hud="preview"] [data-action="open"]').trigger('click')
    await flushPromises()
    expect(invoke).toHaveBeenCalledWith('open_hud', expect.objectContaining({ request: expect.objectContaining({ id: 'preview' }) }))
    expect(wrapper.find('[data-hud="preview"] [data-action="close"]').exists()).toBe(true)

    await wrapper.find('[data-action="edit-mode"]').trigger('click')
    expect(invoke).toHaveBeenCalledWith('set_hud_edit_mode', { enabled: true })
  })

  it('captures a new edit mode shortcut from the key press', async () => {
    const wrapper = await mountView({ prefs: { privacyAccepted: true } })

    await wrapper.find('[data-control="shortcut"]').trigger('keydown', { code: 'F9', ctrlKey: true, altKey: true })
    await wrapper.find('[data-control="shortcut"]').trigger('keydown', { code: 'KeyK' }) // no modifier: ignored
    await flushPromises()

    expect(invoke).toHaveBeenCalledWith('set_edit_shortcut', { shortcut: 'Ctrl+Alt+F9' })
    expect(invoke).not.toHaveBeenCalledWith('set_edit_shortcut', { shortcut: 'K' })
  })

  it('switches automatic mode, forces a profile and edits the mapping', async () => {
    const wrapper = await mountView({ prefs: { privacyAccepted: true } })

    await wrapper.find('[data-control="auto"]').setValue(true)
    await wrapper.find('[data-control="forced"]').setValue('mining')
    await wrapper.find('[data-map="foot:preview"]').setValue(true)
    await flushPromises()

    expect(wrapper.find('[data-testid="profile"]').text()).toBeTruthy()
    expect(wrapper.find('[data-control="auto"]').element.checked).toBe(true)
    expect(wrapper.find('[data-control="forced"]').element.value).toBe('mining')
    expect(wrapper.find('[data-map="foot:preview"]').element.checked).toBe(true)
  })
})
