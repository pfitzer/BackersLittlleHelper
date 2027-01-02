import { describe, it, expect, vi, beforeEach } from 'vitest'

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
import { useTelemetry, resetTelemetryState, readGameConfig, PREVIEW_FIELDS } from '../useTelemetry'

const CFG_PATH = 'C:\\RSI\\StarCitizen\\LIVE\\USER.cfg'

let listeners
let files

function mockFiles({ prefs, cfg } = {}) {
  files = {
    'settings.json': JSON.stringify({ installationDirectory: 'C:\\RSI' }),
    ...(prefs ? { 'telemetry.json': JSON.stringify(prefs) } : {}),
    ...(cfg !== undefined ? { [CFG_PATH]: cfg } : {})
  }
  exists.mockImplementation(async path => path in files)
  readTextFile.mockImplementation(async path => files[path])
}

describe('useTelemetry', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetTelemetryState()
    listeners = {}
    listen.mockImplementation(async (name, handler) => { listeners[name] = handler; return () => {} })
    writeTextFile.mockResolvedValue()
    mkdir.mockResolvedValue()
    invoke.mockImplementation(async command => {
      if (command === 'telemetry_status') return { state: 'disconnected', lastError: null }
      return undefined
    })
    mockFiles({ cfg: '' })
  })

  it('reads passphrase, port and flags from the USER.cfg', async () => {
    mockFiles({ cfg: 'server.game.telemetry.enabled = 1\nserver.game.telemetry.passphrase = abc123\ngrpc.client.server.port = 2950\ngrpc.client.server.external = 1\n' })

    const config = await readGameConfig()

    expect(config).toEqual({ found: true, enabled: true, passphrase: 'abc123', port: 2950, external: true })
  })

  it('reports nothing found without installation directory or USER.cfg', async () => {
    files = {}
    expect((await readGameConfig()).found).toBe(false)

    mockFiles()
    expect((await readGameConfig()).found).toBe(false)
  })

  it('initialises: registers listeners, loads status and requests the preview fields', async () => {
    const telemetry = useTelemetry()

    await telemetry.init()

    expect(Object.keys(listeners).sort()).toEqual(['telemetry://frame', 'telemetry://status'])
    expect(invoke).toHaveBeenCalledWith('telemetry_set_fields', { fields: PREVIEW_FIELDS })
    expect(telemetry.status.value.state).toBe('disconnected')
  })

  it('only initialises once', async () => {
    await useTelemetry().init()
    await useTelemetry().init()

    expect(listen).toHaveBeenCalledTimes(2)
  })

  it('updates status and frame from backend events', async () => {
    const telemetry = useTelemetry()
    await telemetry.init()

    listeners['telemetry://status']({ payload: { state: 'connected', lastError: null } })
    listeners['telemetry://frame']({ payload: { sequence: 1, fields: { speed: 12 } } })

    expect(telemetry.connected.value).toBe(true)
    expect(telemetry.frame.value.fields.speed).toBe(12)
  })

  it('connects with trimmed input and empty values as null', async () => {
    const telemetry = useTelemetry()

    await telemetry.connect({ passphrase: '  secret  ', address: ' 127.0.0.1:2942 ' })
    await telemetry.connect({ passphrase: '  ', address: '' })

    expect(invoke).toHaveBeenNthCalledWith(1, 'telemetry_connect', { passphrase: 'secret', addr: '127.0.0.1:2942' })
    expect(invoke).toHaveBeenNthCalledWith(2, 'telemetry_connect', { passphrase: null, addr: null })
  })

  it('shows backend validation errors', async () => {
    invoke.mockRejectedValueOnce('only local addresses are allowed')
    const telemetry = useTelemetry()

    await telemetry.connect({ passphrase: 'x', address: '10.0.0.1:2942' })

    expect(telemetry.commandError.value).toBe('only local addresses are allowed')
    expect(telemetry.busy.value).toBe(false)
  })

  it('disconnects through the backend', async () => {
    const telemetry = useTelemetry()

    await telemetry.disconnect()

    expect(invoke).toHaveBeenCalledWith('telemetry_disconnect')
  })

  it('never writes the passphrase to the preferences file', async () => {
    mockFiles({ cfg: 'server.game.telemetry.passphrase = topsecret\n' })
    const telemetry = useTelemetry()
    await telemetry.init()

    await telemetry.setAutoConnect(true)
    await telemetry.acceptPrivacy()

    for (const call of writeTextFile.mock.calls) {
      expect(call[1]).not.toContain('topsecret')
    }
    expect(JSON.parse(writeTextFile.mock.calls.at(-1)[1])).toEqual({ autoConnect: true, privacyAccepted: true })
  })

  it('auto-connects with the USER.cfg values only when enabled and the privacy notice is accepted', async () => {
    mockFiles({ prefs: { autoConnect: true, privacyAccepted: true }, cfg: 'server.game.telemetry.passphrase = abc\ngrpc.client.server.port = 2950\n' })

    await useTelemetry().autoConnect()

    expect(invoke).toHaveBeenCalledWith('telemetry_connect', { passphrase: 'abc', addr: '127.0.0.1:2950' })
  })

  it.each([
    [{ autoConnect: true, privacyAccepted: false }],
    [{ autoConnect: false, privacyAccepted: true }]
  ])('does not auto-connect with preferences %o', async prefs => {
    mockFiles({ prefs, cfg: 'server.game.telemetry.passphrase = abc\n' })

    expect(await useTelemetry().autoConnect()).toBe(false)
    expect(invoke).not.toHaveBeenCalledWith('telemetry_connect', expect.anything())
  })
})
