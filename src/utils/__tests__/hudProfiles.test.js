import { describe, it, expect } from 'vitest'
import { detectProfile, signalFromFrame, createProfileDetector, PROFILES, DEFAULT_MAPPING } from '../hudProfiles'

const inGame = { state: 'IN_GAME', menuOpen: false }
const signal = (over = {}) => ({ connected: true, game: inGame, locomotion: 'SEATED', operatorMode: 'FLIGHT', ...over })

describe('detectProfile', () => {
  it.each([
    ['ON_FOOT', null, 'foot'],
    ['EVA', null, 'foot'],
    ['SEATED', 'MINING', 'mining'],
    ['SEATED', 'SALVAGE', 'salvage'],
    ['SEATED', 'FLIGHT', 'flight'],
    ['SEATED', 'COMBAT', 'flight'],
    ['SEATED', 'TURRET', 'flight'],
    ['SEATED', 'MISSILE', 'flight'],
    ['SEATED', 'SCANNING', 'flight'],
    ['SEATED', 'QUANTUM_NAVIGATION', 'flight'],
    ['SEATED', 'REFUEL', 'flight'],
    ['SEATED', 'INACTIVE', 'flight'],
    ['SEATED', null, 'flight'],
    [null, null, null],
    ['UNKNOWN', null, null]
  ])('locomotion %s with operator mode %s gives %s', (locomotion, operatorMode, expected) => {
    expect(detectProfile(signal({ locomotion, operatorMode }))).toBe(expected)
  })

  it('ignores the operator mode while on foot', () => {
    expect(detectProfile(signal({ locomotion: 'ON_FOOT', operatorMode: 'MINING' }))).toBe('foot')
  })

  it('shows nothing when not connected', () => {
    expect(detectProfile(signal({ connected: false }))).toBeNull()
  })

  it.each([
    ['front end', { state: 'FRONT_END', menuOpen: false }],
    ['loading', { state: 'LOADING', menuOpen: false }],
    ['unspecified', { state: 'UNSPECIFIED', menuOpen: false }],
    ['pause menu', { state: 'IN_GAME', menuOpen: true }],
    ['no game info', null]
  ])('shows nothing in %s', (_name, game) => {
    expect(detectProfile(signal({ game }))).toBeNull()
  })

  it('only returns known profiles and the default mapping covers all of them', () => {
    expect(Object.keys(DEFAULT_MAPPING).sort()).toEqual([...PROFILES].sort())
  })
})

describe('signalFromFrame', () => {
  it('reads the enum names and the game state from a frame payload', () => {
    const frame = {
      fields: { locomotion: { ordinal: 3, name: 'SEATED' }, operator_mode: { ordinal: 7, name: 'MINING' } },
      game: inGame
    }

    expect(signalFromFrame(frame, true)).toEqual({ connected: true, game: inGame, locomotion: 'SEATED', operatorMode: 'MINING' })
  })

  it('tolerates missing frames, null values and undefined enum members', () => {
    expect(signalFromFrame(null, false)).toEqual({ connected: false, game: null, locomotion: null, operatorMode: null })
    expect(signalFromFrame({ fields: { locomotion: null, operator_mode: { ordinal: 99, name: null } } }, true).locomotion).toBeNull()
    expect(signalFromFrame({ fields: { operator_mode: { ordinal: 99, name: null } } }, true).operatorMode).toBeNull()
  })
})

describe('createProfileDetector', () => {
  it('starts without a profile and takes a new one only after the dwell time', () => {
    const detector = createProfileDetector({ dwellMs: 1000, hideMs: 500 })

    expect(detector.update('flight', 0)).toBeNull()
    expect(detector.update('flight', 999)).toBeNull()
    expect(detector.update('flight', 1000)).toBe('flight')
  })

  it('does not flicker on a short change and keeps the profile', () => {
    const detector = createProfileDetector({ dwellMs: 1000, hideMs: 500 })
    detector.force('flight', 0)

    expect(detector.update('mining', 100)).toBe('flight')
    expect(detector.update('flight', 600)).toBe('flight') // back before the dwell time ended
    expect(detector.update('mining', 700)).toBe('flight')
    expect(detector.update('mining', 1600)).toBe('flight') // only 900 ms since the restart
    expect(detector.update('mining', 1700)).toBe('mining')
  })

  it('restarts the dwell time when the candidate changes', () => {
    const detector = createProfileDetector({ dwellMs: 1000, hideMs: 500 })

    detector.update('flight', 0)
    detector.update('foot', 800)
    expect(detector.update('foot', 1500)).toBeNull()
    expect(detector.update('foot', 1800)).toBe('foot')
  })

  it('hides faster than it shows', () => {
    const detector = createProfileDetector({ dwellMs: 1000, hideMs: 400 })
    detector.force('flight', 0)

    expect(detector.update(null, 100)).toBe('flight')
    expect(detector.update(null, 500)).toBeNull()
  })

  it('a zero dwell time switches at once', () => {
    const detector = createProfileDetector({ dwellMs: 0, hideMs: 0 })

    expect(detector.update('mining', 5)).toBe('mining')
  })

  it('setDwell changes the delay and never lets hiding take longer than showing', () => {
    const detector = createProfileDetector({ dwellMs: 1500, hideMs: 1000 })
    detector.setDwell(200)

    expect(detector.update('foot', 0)).toBeNull()
    expect(detector.update('foot', 200)).toBe('foot')
    expect(detector.update(null, 300)).toBe('foot')
    expect(detector.update(null, 500)).toBeNull()
  })

  it('force takes a profile immediately', () => {
    const detector = createProfileDetector()

    expect(detector.force('salvage', 10)).toBe('salvage')
    expect(detector.profile).toBe('salvage')
  })
})
