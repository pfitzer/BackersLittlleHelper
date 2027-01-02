import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref, computed } from 'vue'

const frame = ref(null)
const connectedState = ref(true)
vi.mock('../useTelemetry', () => ({
  useTelemetry: () => ({ frame, connected: computed(() => connectedState.value) })
}))

const openState = ref({})
const open = vi.fn(async id => { openState.value = { ...openState.value, [id]: true } })
const close = vi.fn(async id => { openState.value = { ...openState.value, [id]: false } })
vi.mock('../useHuds', () => ({
  AVAILABLE_HUDS: ['preview', 'flight'],
  useHuds: () => ({ openState, open, close, init: async () => {} })
}))

vi.mock('@tauri-apps/plugin-fs', () => ({
  BaseDirectory: { AppData: 0 },
  exists: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
  mkdir: vi.fn()
}))

import { exists, readTextFile, writeTextFile, mkdir } from '@tauri-apps/plugin-fs'
import { useHudProfiles, resetProfileState, normalizeSettings, managedHuds, desiredHuds } from '../useHudProfiles'

const DEFAULT = { auto: true, dwellMs: 0, forced: null, pinned: [], mapping: { foot: ['onfoot'], flight: ['flight'], mining: ['mining'], salvage: [] } }

const seatedFrame = mode => ({
  fields: { locomotion: { ordinal: 3, name: 'SEATED' }, operator_mode: { ordinal: 2, name: mode } },
  game: { state: 'IN_GAME', menuOpen: false }
})

describe('helpers', () => {
  it('normalizeSettings repairs broken files', () => {
    expect(normalizeSettings(null).auto).toBe(false)
    const settings = normalizeSettings({ auto: true, dwellMs: 99999, forced: 'nope', pinned: ['a', 5], mapping: { foot: 'x', flight: ['a'] } })

    expect(settings).toMatchObject({ auto: true, dwellMs: 10000, forced: null, pinned: ['a'] })
    expect(settings.mapping.flight).toEqual(['a'])
    expect(settings.mapping.foot).toEqual(['onfoot']) // broken entry: default kept
  })

  it('managedHuds are those in a mapping or pinned and available', () => {
    const config = { ...DEFAULT, pinned: ['preview'], mapping: { ...DEFAULT.mapping, flight: ['flight', 'gone'] } }

    expect(managedHuds(config, ['preview', 'flight', 'other'])).toEqual(['preview', 'flight'])
  })

  it('desiredHuds has the mapped and the pinned HUDs, and none without a profile', () => {
    const config = { ...DEFAULT, pinned: ['preview'] }

    expect([...desiredHuds(config, 'flight', ['preview', 'flight'])].sort()).toEqual(['flight', 'preview'])
    expect(desiredHuds(config, null, ['preview', 'flight']).size).toBe(0)
  })
})

describe('useHudProfiles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetProfileState()
    frame.value = null
    connectedState.value = true
    openState.value = {}
    exists.mockResolvedValue(false)
    writeTextFile.mockResolvedValue()
    mkdir.mockResolvedValue()
  })

  afterEach(() => vi.useRealTimers())

  async function ready(overrides = {}) {
    const profiles = useHudProfiles()
    await profiles.init()
    profiles.settings.value = { ...DEFAULT, ...overrides }
    profiles.setDwell(profiles.settings.value.dwellMs)
    return profiles
  }

  it('does nothing while automatic mode is off', async () => {
    const profiles = await ready({ auto: false })
    frame.value = seatedFrame('FLIGHT')

    await profiles.tick(0)

    expect(open).not.toHaveBeenCalled()
  })

  it('opens the HUDs of the profile without remembering them, and closes them when it ends', async () => {
    const profiles = await ready()
    frame.value = seatedFrame('FLIGHT')

    await profiles.tick(0)
    expect(profiles.profile.value).toBe('flight')
    expect(open).toHaveBeenCalledWith('flight', { remember: false })

    connectedState.value = false
    await profiles.tick(1)
    expect(close).toHaveBeenCalledWith('flight', { remember: false })
  })

  it('hides the HUDs in the pause menu', async () => {
    const profiles = await ready()
    frame.value = seatedFrame('FLIGHT')
    await profiles.tick(0)

    frame.value = { ...seatedFrame('FLIGHT'), game: { state: 'IN_GAME', menuOpen: true } }
    await profiles.tick(1)

    expect(close).toHaveBeenCalledWith('flight', { remember: false })
  })

  it('does not close a HUD the player opened by hand', async () => {
    openState.value = { flight: true } // open already, not opened by automatic mode
    const profiles = await ready()
    frame.value = seatedFrame('FLIGHT')
    await profiles.tick(0)
    expect(open).not.toHaveBeenCalled()

    connectedState.value = false
    await profiles.tick(1)

    expect(close).not.toHaveBeenCalled()
  })

  it('waits for the dwell time before switching profiles', async () => {
    const profiles = await ready({ dwellMs: 1000 })
    frame.value = seatedFrame('FLIGHT')

    await profiles.tick(0)
    expect(profiles.profile.value).toBeNull()
    await profiles.tick(1000)
    expect(profiles.profile.value).toBe('flight')
  })

  it('a forced profile wins at once and can be cleared again', async () => {
    const profiles = await ready({ dwellMs: 5000 })
    frame.value = seatedFrame('FLIGHT')

    await profiles.setForced('mining')
    expect(profiles.profile.value).toBe('mining')
    expect(profiles.detected.value).toBe('flight')

    await profiles.setForced(null)
    expect(profiles.settings.value.forced).toBeNull()
  })

  it('pinned HUDs are open in every profile but hidden without one', async () => {
    const profiles = await ready({ pinned: ['preview'] })
    frame.value = { fields: { locomotion: { ordinal: 1, name: 'ON_FOOT' } }, game: { state: 'IN_GAME', menuOpen: false } }

    await profiles.tick(0)
    expect(open).toHaveBeenCalledWith('preview', { remember: false })

    connectedState.value = false
    await profiles.tick(1)
    expect(close).toHaveBeenCalledWith('preview', { remember: false })
  })

  it('an edited mapping decides which HUD belongs to a profile', async () => {
    const profiles = await ready({ mapping: { ...DEFAULT.mapping, mining: ['preview'] } })
    frame.value = seatedFrame('MINING')

    await profiles.tick(0)

    expect(open).toHaveBeenCalledWith('preview', { remember: false })
    expect(open).not.toHaveBeenCalledWith('flight', expect.anything())
  })

  it('turning automatic mode off closes what it opened', async () => {
    const profiles = await ready()
    frame.value = seatedFrame('FLIGHT')
    await profiles.tick(0)

    await profiles.setAuto(false)

    expect(close).toHaveBeenCalledWith('flight', { remember: false })
  })

  it('saves and loads the settings', async () => {
    const profiles = await ready({ auto: false })

    await profiles.setMapped('mining', 'preview', true)
    await profiles.setPinned('flight', true)
    await profiles.flush()

    const saved = JSON.parse(writeTextFile.mock.calls.at(-1)[1])
    expect(saved.mapping.mining).toContain('preview')
    expect(saved.pinned).toEqual(['flight'])

    resetProfileState()
    exists.mockResolvedValue(true)
    readTextFile.mockResolvedValue(JSON.stringify(saved))
    const again = useHudProfiles()
    await again.init()
    expect(again.settings.value.pinned).toEqual(['flight'])
  })
})
