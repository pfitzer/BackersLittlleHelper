import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@tauri-apps/plugin-fs', () => ({
  BaseDirectory: { AppData: 0 },
  exists: vi.fn(),
  readTextFile: vi.fn()
}))

import { exists, readTextFile } from '@tauri-apps/plugin-fs'
import { normalizeLayout, layoutFields, loadHudLayout, DEFAULT_LAYOUTS, WIDGET_TYPES } from '../hudLayouts'
import { MOCK_CATALOG } from '../telemetryMock'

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

    expect(layout).toEqual({ direction: 'vertical', widgets: [{ type: 'chips', fields: ['health'] }, { type: 'bar', field: 'health' }] })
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

  it('supports rows of up to four widgets, but not nested rows or empty ones', () => {
    const layout = normalizeLayout({
      widgets: [
        { type: 'row', widgets: [1, 2, 3, 4, 5].map(() => ({ type: 'value', field: 'speed' })) },
        { type: 'row', widgets: [{ type: 'row', widgets: [{ type: 'value', field: 'speed' }] }] },
        { type: 'row', widgets: [{ type: 'hologram' }] },
        { type: 'row' }
      ]
    })

    expect(layout.widgets).toHaveLength(1)
    expect(layout.widgets[0].widgets).toHaveLength(4)
  })

  it('keeps the options of the graphic widgets and drops bad ones', () => {
    const layout = normalizeLayout({
      widgets: [
        { type: 'warning', field: 'breathable', text: 'NO AIR', invert: true },
        { type: 'warning', field: 'a', invert: 'yes' },
        { type: 'thermo', field: 'ext_temp', min: -40, max: 60 },
        { type: 'thermo', field: 'b', min: 10, max: 5 },
        { type: 'contract', field: 'ignored' },
        { type: 'ring', field: 'oxygen' },
        { type: 'body', field: 'health' },
        { type: 'pulse', field: 'heart_rate' }
      ]
    })

    expect(layout.widgets[0]).toEqual({ type: 'warning', field: 'breathable', text: 'NO AIR', invert: true })
    expect(layout.widgets[1]).toEqual({ type: 'warning', field: 'a' })
    expect(layout.widgets[2]).toEqual({ type: 'thermo', field: 'ext_temp', min: -40, max: 60 })
    expect(layout.widgets[3]).toEqual({ type: 'thermo', field: 'b' })
    expect(layout.widgets[4]).toEqual({ type: 'contract' })
    expect(layout.widgets.map(widget => widget.type).slice(5)).toEqual(['ring', 'body', 'pulse'])
  })

  it('checks the fields inside rows against the catalog', () => {
    const layout = normalizeLayout({ widgets: [{ type: 'row', widgets: [{ type: 'ring', field: 'nope' }, { type: 'ring', field: 'oxygen' }] }] }, new Set(['oxygen']))

    expect(layout).toEqual({ direction: 'vertical', widgets: [{ type: 'row', widgets: [{ type: 'ring', field: 'oxygen' }] }] })
  })

  it('supports lamps like chips and shields only with all four faces', () => {
    const layout = normalizeLayout({
      widgets: [
        { type: 'lamps', fields: ['a', 'nope', 'b'] },
        { type: 'lamps', fields: [] },
        { type: 'shield', fields: ['f', 'b', 'l', 'r'] },
        { type: 'shield', fields: ['f', 'b', 'l'] },
        { type: 'shield', fields: ['f', 'b', 'l', 'nope'] }
      ]
    }, new Set(['a', 'b', 'f', 'l', 'r']))

    expect(layout.widgets).toEqual([
      { type: 'lamps', fields: ['a', 'b'] },
      { type: 'shield', fields: ['f', 'b', 'l', 'r'] }
    ])
    expect(layoutFields(layout).sort()).toEqual(['a', 'b', 'f', 'l', 'r'])
  })

  it('supports the silhouette only with all seven fields', () => {
    const known = new Set(['hull', 'f', 'b', 'l', 'r', 'name', 'type'])
    const seven = ['hull', 'f', 'b', 'l', 'r', 'name', 'type']
    const layout = normalizeLayout({
      widgets: [
        { type: 'silhouette', fields: seven },
        { type: 'silhouette', fields: seven.slice(0, 5) },
        { type: 'silhouette', fields: [...seven.slice(0, 6), 'nope'] }
      ]
    }, known)

    expect(layout.widgets).toEqual([{ type: 'silhouette', fields: seven }])
  })

  it('only uses catalog fields that exist in the flight and on-foot HUD defaults', () => {
    const known = new Set(MOCK_CATALOG.map(entry => entry.id))
    for (const id of ['flight', 'mining', 'salvage', 'onfoot', 'preview']) {
      expect(normalizeLayout(DEFAULT_LAYOUTS[id], known)).toEqual(DEFAULT_LAYOUTS[id])
    }
  })

  it('keeps a valid direction and falls back to vertical for a missing or wrong one', () => {
    const widgets = [{ type: 'value', field: 'speed' }]

    expect(normalizeLayout({ direction: 'horizontal', widgets }).direction).toBe('horizontal')
    expect(normalizeLayout({ widgets }).direction).toBe('vertical')
    expect(normalizeLayout({ direction: 'diagonal', widgets }).direction).toBe('vertical')
  })

  it('supports columns that hold rows, but no columns in rows or columns in columns', () => {
    const layout = normalizeLayout({
      widgets: [
        {
          type: 'column',
          widgets: [
            { type: 'row', widgets: [{ type: 'value', field: 'a' }, { type: 'column', widgets: [{ type: 'value', field: 'b' }] }] },
            { type: 'column', widgets: [{ type: 'value', field: 'c' }] },
            { type: 'bar', field: 'd' }
          ]
        },
        { type: 'column', widgets: [] },
        { type: 'column' }
      ]
    })

    expect(layout.widgets).toHaveLength(1)
    const [row, bar] = layout.widgets[0].widgets
    expect(row).toEqual({ type: 'row', widgets: [{ type: 'value', field: 'a' }] })
    expect(bar).toEqual({ type: 'bar', field: 'd' })
    expect(layout.widgets[0].widgets).toHaveLength(2)
  })

  it('limits a column to ten widgets', () => {
    const layout = normalizeLayout({ widgets: [{ type: 'column', widgets: Array.from({ length: 15 }, () => ({ type: 'value', field: 'a' })) }] })

    expect(layout.widgets[0].widgets).toHaveLength(10)
  })

  it('the built-in HUDs are wide: horizontal with columns', () => {
    for (const layout of Object.values(DEFAULT_LAYOUTS)) {
      expect(layout.direction).toBe('horizontal')
      expect(layout.widgets.some(widget => widget.type === 'column')).toBe(true)
    }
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

  it('finds the fields of widgets inside rows', () => {
    const fields = layoutFields({ widgets: [{ type: 'column', widgets: [{ type: 'row', widgets: [{ type: 'ring', field: 'oxygen' }, { type: 'chips', fields: ['a'] }] }] }, { type: 'contract' }] })

    expect(fields.sort()).toEqual(['a', 'oxygen'])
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

    expect(await loadHudLayout('preview')).toEqual({ direction: 'vertical', widgets: [{ type: 'value', field: 'speed' }] })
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

    expect(await loadHudLayout('unknown')).toEqual({ direction: 'horizontal', widgets: [] })
  })
})
