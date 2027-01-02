import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@tauri-apps/plugin-fs', () => ({
  BaseDirectory: { AppData: 0 },
  exists: vi.fn(),
  readTextFile: vi.fn()
}))

import { exists, readTextFile } from '@tauri-apps/plugin-fs'
import { normalizeLayout, layoutFields, loadHudLayout, DEFAULT_LAYOUTS, WIDGET_TYPES } from '../hudLayouts'

describe('normalizeLayout', () => {
  it('keeps valid widgets in order', () => {
    const layout = normalizeLayout({
      widgets: [
        { type: 'value', field: 'speed' },
        { type: 'chips', fields: ['locomotion', 'operator_mode'] },
        { type: 'warning', field: 'ann_misl', text: 'MISSILE' },
        { type: 'log', field: 'qt_state', max: 3 }
      ]
    })

    expect(layout.widgets.map(widget => widget.type)).toEqual(['value', 'chips', 'warning', 'log'])
    expect(layout.widgets[3].max).toBe(3)
  })

  it('drops unknown types, missing fields and unknown catalog fields', () => {
    const known = new Set(['speed', 'health'])
    const layout = normalizeLayout(
      {
        widgets: [
          { type: 'hologram', field: 'speed' },
          { type: 'value' },
          { type: 'value', field: 'nope' },
          { type: 'chips', fields: ['nope', 'health'] },
          { type: 'chips', fields: ['nope'] },
          null,
          'text',
          { type: 'bar', field: 'health' }
        ]
      },
      known
    )

    expect(layout).toEqual({ widgets: [{ type: 'chips', fields: ['health'] }, { type: 'bar', field: 'health' }] })
  })

  it('returns null when nothing usable is left', () => {
    expect(normalizeLayout(null)).toBeNull()
    expect(normalizeLayout({})).toBeNull()
    expect(normalizeLayout({ widgets: 'x' })).toBeNull()
    expect(normalizeLayout({ widgets: [{ type: 'x' }] })).toBeNull()
  })

  it('limits the log size and the text length', () => {
    const layout = normalizeLayout({ widgets: [{ type: 'log', field: 'a', max: 999 }, { type: 'log', field: 'b', max: 'x' }, { type: 'warning', field: 'c', text: 'x'.repeat(100) }] })

    expect(layout.widgets[0].max).toBe(20)
    expect(layout.widgets[1].max).toBe(5)
    expect(layout.widgets[2].text).toHaveLength(24)
  })

  it('knows the widget types of the default layouts', () => {
    for (const layout of Object.values(DEFAULT_LAYOUTS)) {
      expect(normalizeLayout(layout)).toEqual(layout)
      for (const widget of layout.widgets) expect(WIDGET_TYPES).toContain(widget.type)
    }
  })
})

describe('layoutFields', () => {
  it('lists each needed field once', () => {
    const fields = layoutFields({ widgets: [{ type: 'value', field: 'speed' }, { type: 'bar', field: 'speed' }, { type: 'chips', fields: ['a', 'b'] }] })

    expect(fields.sort()).toEqual(['a', 'b', 'speed'])
  })
})

describe('loadHudLayout', () => {
  beforeEach(() => vi.clearAllMocks())

  it('uses the default when there is no file', async () => {
    exists.mockResolvedValue(false)

    expect(await loadHudLayout('preview')).toEqual(DEFAULT_LAYOUTS.preview)
  })

  it('uses the saved layout of that HUD', async () => {
    exists.mockResolvedValue(true)
    readTextFile.mockResolvedValue(JSON.stringify({ preview: { widgets: [{ type: 'value', field: 'speed' }] } }))

    expect(await loadHudLayout('preview')).toEqual({ widgets: [{ type: 'value', field: 'speed' }] })
  })

  it('falls back to the default for a broken file or an unusable entry', async () => {
    exists.mockResolvedValue(true)
    readTextFile.mockResolvedValue('{ not json')
    expect(await loadHudLayout('preview')).toEqual(DEFAULT_LAYOUTS.preview)

    readTextFile.mockResolvedValue(JSON.stringify({ preview: { widgets: [{ type: 'x' }] } }))
    expect(await loadHudLayout('preview')).toEqual(DEFAULT_LAYOUTS.preview)
  })

  it('has an empty layout for a HUD that is not built yet', async () => {
    exists.mockResolvedValue(false)

    expect(await loadHudLayout('flight')).toEqual({ widgets: [] })
  })
})
