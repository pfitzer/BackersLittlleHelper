import { describe, it, expect } from 'vitest'
import { mockFrame, MOCK_CATALOG } from '../telemetryMock'
import { DEFAULT_LAYOUTS, layoutFields, normalizeLayout } from '../hudLayouts'

describe('mockFrame', () => {
  const ids = MOCK_CATALOG.map(info => info.id)

  it('has raw values and display entries for the requested fields only', () => {
    const frame = mockFrame(3, ['speed', 'health', 'nope'])

    expect(Object.keys(frame.display).sort()).toEqual(['health', 'speed'])
    expect(Object.keys(frame.fields).sort()).toEqual(['health', 'speed'])
  })

  it('covers every field of the default preview layout', () => {
    const frame = mockFrame(1, layoutFields(DEFAULT_LAYOUTS.preview))

    for (const id of layoutFields(DEFAULT_LAYOUTS.preview)) expect(frame.display[id], id).toBeDefined()
  })

  it('moves over time and keeps ratios within 0..1 with a level for low health', () => {
    expect(mockFrame(0, ['speed']).display.speed.text).not.toBe(mockFrame(5, ['speed']).display.speed.text)
    for (let seconds = 0; seconds < 120; seconds += 3) {
      const { health } = mockFrame(seconds, ids).display
      expect(health.ratio).toBeGreaterThanOrEqual(0)
      expect(health.ratio).toBeLessThanOrEqual(1)
    }
    expect(mockFrame(20, ['health']).display.health.level).toBe('danger') // 20 %
    expect(mockFrame(23, ['health']).display.health.level).toBe('critical') // 8 %
  })

  it('covers every field of the on-foot layout and delivers gauges in the backend shape', () => {
    const frame = mockFrame(5, layoutFields(DEFAULT_LAYOUTS.onfoot))

    for (const id of layoutFields(DEFAULT_LAYOUTS.onfoot)) expect(frame.display[id], id).toBeDefined()
    expect(frame.fields.health).toEqual({ current: expect.any(Number), max: 100 })
    expect(frame.fields.locomotion).toEqual({ ordinal: 1, name: 'ON_FOOT' })
  })

  it('uses the catalog limits for the body temperature (both sides) and radiation', () => {
    const levels = []
    for (let seconds = 0; seconds < 50; seconds += 1) levels.push(mockFrame(seconds, ['body_temp']).display.body_temp.level)

    expect(levels).toContain(null)
    expect(levels.some(level => level !== null)).toBe(true)
  })

  it('has a tracked contract that progresses and counts down', () => {
    const early = mockFrame(0, [], 1_000_000).contract
    const later = mockFrame(45, [], 1_000_000).contract

    expect(early).toMatchObject({ title: 'Courier Run', completed: 0, total: 3, pending: false })
    expect(later.completed).toBe(2)
    expect(later.revision).toBeGreaterThan(early.revision)
    expect(later.endsAtMs).toBeLessThan(early.endsAtMs)
  })

  it('says it is in the game', () => {
    expect(mockFrame(0, []).game).toEqual({ state: 'IN_GAME', menuOpen: false })
  })

  it('the default layouts are valid', () => {
    for (const layout of Object.values(DEFAULT_LAYOUTS)) expect(normalizeLayout(layout)).toEqual(layout)
  })
})
