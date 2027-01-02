import { BaseDirectory, exists, readTextFile } from '@tauri-apps/plugin-fs'

/**
 * Widget layout of a HUD: which widgets, in which order.
 *
 * Format (file `hud-layouts.json` in the app data folder, one entry per HUD id; a HUD without an
 * entry uses the default below):
 *
 *   { "preview": { "widgets": [
 *       { "type": "value",   "field": "speed" },
 *       { "type": "bar",     "field": "health" },
 *       { "type": "warning", "field": "ann_misl", "text": "MISSILE" },
 *       { "type": "compass", "field": "heading" },
 *       { "type": "chips",   "fields": ["locomotion", "operator_mode"] },
 *       { "type": "log",     "field": "qt_state", "max": 5 }
 *   ] } }
 *
 * Fields are ids of the SDK field catalog. Scale and opacity are not part of the layout: they
 * belong to the window and are saved in huds.json.
 */

export const LAYOUT_FILE = 'hud-layouts.json'

export const WIDGET_TYPES = ['value', 'bar', 'warning', 'compass', 'chips', 'log']

const SINGLE_FIELD_TYPES = ['value', 'bar', 'warning', 'compass', 'log']
const MAX_WIDGETS = 40
const DEFAULT_LOG_ENTRIES = 5

export const DEFAULT_LAYOUTS = {
  preview: {
    widgets: [
      { type: 'chips', fields: ['locomotion', 'operator_mode'] },
      { type: 'value', field: 'veh_name' },
      { type: 'value', field: 'speed' },
      { type: 'value', field: 'alt' },
      { type: 'compass', field: 'heading' },
      { type: 'bar', field: 'health' },
      { type: 'bar', field: 'hull' },
      { type: 'warning', field: 'ann_misl', text: 'MISSILE' },
      { type: 'log', field: 'qt_state', max: 5 }
    ]
  }
}

function normalizeWidget(widget, known) {
  if (!widget || typeof widget !== 'object' || !WIDGET_TYPES.includes(widget.type)) return null
  const isKnown = id => typeof id === 'string' && (!known || known.has(id))

  if (widget.type === 'chips') {
    const fields = Array.isArray(widget.fields) ? widget.fields.filter(isKnown) : []
    return fields.length ? { type: 'chips', fields } : null
  }
  if (!SINGLE_FIELD_TYPES.includes(widget.type) || !isKnown(widget.field)) return null

  const result = { type: widget.type, field: widget.field }
  if (widget.type === 'warning' && typeof widget.text === 'string') result.text = widget.text.slice(0, 24)
  if (widget.type === 'log') {
    const max = Number(widget.max)
    result.max = Number.isInteger(max) ? Math.min(Math.max(max, 1), 20) : DEFAULT_LOG_ENTRIES
  }
  return result
}

/**
 * Validates a layout from a file: unknown widget types and fields are dropped, so a layout from an
 * older or newer version never breaks the HUD. Returns null if nothing usable is left.
 * `knownFields` (a Set of catalog ids) is optional.
 */
export function normalizeLayout(layout, knownFields = null) {
  if (!layout || !Array.isArray(layout.widgets)) return null
  const widgets = layout.widgets
    .slice(0, MAX_WIDGETS)
    .map(widget => normalizeWidget(widget, knownFields))
    .filter(Boolean)
  return widgets.length ? { widgets } : null
}

/** The catalog fields a layout needs. */
export function layoutFields(layout) {
  const ids = new Set()
  for (const widget of layout.widgets) {
    if (widget.field) ids.add(widget.field)
    for (const id of widget.fields ?? []) ids.add(id)
  }
  return [...ids]
}

/** The saved layout of a HUD, or its default. */
export async function loadHudLayout(id, knownFields = null) {
  try {
    if (await exists(LAYOUT_FILE, { baseDir: BaseDirectory.AppData })) {
      const saved = JSON.parse(await readTextFile(LAYOUT_FILE, { baseDir: BaseDirectory.AppData }))
      const layout = normalizeLayout(saved?.[id], knownFields)
      if (layout) return layout
    }
  } catch (error) {
    console.error('Error loading HUD layout:', error)
  }
  return DEFAULT_LAYOUTS[id] ?? { widgets: [] }
}
