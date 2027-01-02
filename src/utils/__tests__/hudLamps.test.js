import { describe, it, expect } from 'vitest'
import { lampState, isMajorAnnunciator } from '../hudLamps'

describe('lampState', () => {
  it('reads annunciator states', () => {
    expect(lampState({ name: 'NOMINAL' })).toEqual({ state: 'ok', flash: false })
    expect(lampState({ name: 'OFF' })).toEqual({ state: 'off', flash: false })
    expect(lampState({ name: 'MINOR_ON' })).toEqual({ state: 'minor', flash: false })
    expect(lampState({ name: 'MINOR_FLASHING' })).toEqual({ state: 'minor', flash: true })
    expect(lampState({ name: 'MAJOR_ON' })).toEqual({ state: 'major', flash: false })
    expect(lampState({ name: 'MAJOR_FLASHING' })).toEqual({ state: 'major', flash: true })
    expect(lampState({ name: 'ANNUNCIATOR_STATE_MAJOR_ON' }).state).toBe('major')
  })

  it('reads availability fields: on, idle (can be toggled) and off', () => {
    expect(lampState({ enabled: true, active: true }).state).toBe('on')
    expect(lampState({ enabled: true, active: false }).state).toBe('idle')
    expect(lampState({ enabled: false, active: true }).state).toBe('off')
  })

  it('reads bools and treats anything else, and missing data, as unknown and never as an alarm', () => {
    expect(lampState(true).state).toBe('on')
    expect(lampState(false).state).toBe('off')
    for (const raw of [undefined, null, 5, 'x', {}, { name: 'UNSPECIFIED' }]) expect(lampState(raw).state).toBe('unknown')
    expect(isMajorAnnunciator(undefined)).toBe(false)
    expect(isMajorAnnunciator({ name: 'MINOR_ON' })).toBe(false)
    expect(isMajorAnnunciator({ name: 'MAJOR_FLASHING' })).toBe(true)
  })
})
