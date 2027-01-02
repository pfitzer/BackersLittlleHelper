import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }))

import { getCurrentWindow } from '@tauri-apps/api/window'
import { getHudId } from '../hudRoute'

describe('getHudId', () => {
  beforeEach(() => {
    window.location.hash = ''
  })

  afterEach(() => {
    vi.clearAllMocks()
    window.location.hash = ''
  })

  it('returns the id from a hud window label', () => {
    getCurrentWindow.mockReturnValue({ label: 'hud-flight' })

    expect(getHudId()).toBe('flight')
  })

  it('returns null for the main window', () => {
    getCurrentWindow.mockReturnValue({ label: 'main' })

    expect(getHudId()).toBeNull()
  })

  it('falls back to the URL hash outside Tauri', () => {
    getCurrentWindow.mockImplementation(() => { throw new Error('not in tauri') })
    window.location.hash = '#/hud/preview'

    expect(getHudId()).toBe('preview')
  })

  it('ignores other hashes outside Tauri', () => {
    getCurrentWindow.mockImplementation(() => { throw new Error('not in tauri') })
    window.location.hash = '#/settings'

    expect(getHudId()).toBeNull()
  })
})
