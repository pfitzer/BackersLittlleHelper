import { describe, it, expect } from 'vitest'
import { mockFrame, MOCK_CATALOG } from '../telemetryMock'
import { DEFAULT_LAYOUTS, layoutFields } from '../hudLayouts'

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
    expect(mockFrame(23, ['health']).display.health.level).toBe('danger')
  })
})
