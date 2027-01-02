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
 *       { "type": "log",     "field": "qt_state", "max": 5 },
 *       { "type": "row", "widgets": [ { "type": "ring", "field": "oxygen" }, { "type": "body", "field": "health" } ] }
 *   ] } }
 *
 * Widget types: value, bar, ring (round gauge), body (figure filled by a ratio), pulse (heart
 * line), thermo (thermometer with the catalog limits as bands; optional "min"/"max"), warning
 * (optional "text", "invert" to warn when the value is false), compass, chips, log, contract
 * (the tracked contract, no field) and row (up to 4 widgets side by side, not nested).
 *
 * Fields are ids of the SDK field catalog. Scale and opacity are not part of the layout: they
 * belong to the window and are saved in huds.json.
 */

export const LAYOUT_FILE = 'hud-layouts.json'

export const WIDGET_TYPES = ['value', 'bar', 'ring', 'body', 'pulse', 'thermo', 'warning', 'compass', 'chips', 'log', 'contract', 'row']

const SINGLE_FIELD_TYPES = ['value', 'bar', 'ring', 'body', 'pulse', 'thermo', 'warning', 'compass', 'log']
const MAX_ROW_WIDGETS = 4
const MAX_WIDGETS = 40
const DEFAULT_LOG_ENTRIES = 5

const ONFOOT_LAYOUT = {
  widgets: [
    { type: 'chips', fields: ['locomotion', 'jurisdiction'] },
    {
      type: 'row',
      widgets: [
        { type: 'body', field: 'health' },
        { type: 'ring', field: 'oxygen' },
        { type: 'pulse', field: 'heart_rate' }
      ]
    },
    { type: 'warning', field: 'breathable', text: 'NO AIR', invert: true },
    { type: 'bar', field: 'hunger' },
    { type: 'bar', field: 'thirst' },
    {
      type: 'row',
      widgets: [
        { type: 'thermo', field: 'body_temp' },
        { type: 'thermo', field: 'ext_temp' },
        { type: 'value', field: 'ambient_radiation' }
      ]
    },
    {
      type: 'row',
      widgets: [
        { type: 'value', field: 'gravity' },
        { type: 'value', field: 'pressure' }
      ]
    },
    { type: 'value', field: 'location' },
    {
      type: 'row',
      widgets: [
        { type: 'value', field: 'crime_stat' },
        { type: 'value', field: 'uec' }
      ]
    },
    { type: 'contract' }
  ]
}

export const DEFAULT_LAYOUTS = {
  onfoot: ONFOOT_LAYOUT,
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

function normalizeWidget(widget, known, inRow = false) {
  if (!widget || typeof widget !== 'object' || !WIDGET_TYPES.includes(widget.type)) return null
  const isKnown = id => typeof id === 'string' && (!known || known.has(id))

  if (widget.type === 'contract') return { type: 'contract' }
  if (widget.type === 'row') {
    if (inRow || !Array.isArray(widget.widgets)) return null
    const widgets = widget.widgets
      .slice(0, MAX_ROW_WIDGETS)
      .map(child => normalizeWidget(child, known, true))
      .filter(Boolean)
    return widgets.length ? { type: 'row', widgets } : null
  }

  if (widget.type === 'chips') {
    const fields = Array.isArray(widget.fields) ? widget.fields.filter(isKnown) : []
    return fields.length ? { type: 'chips', fields } : null
  }
  if (!SINGLE_FIELD_TYPES.includes(widget.type) || !isKnown(widget.field)) return null

  const result = { type: widget.type, field: widget.field }
  if (widget.type === 'warning' && typeof widget.text === 'string') result.text = widget.text.slice(0, 24)
  if (widget.type === 'warning' && widget.invert === true) result.invert = true
  if (widget.type === 'thermo' && Number.isFinite(widget.min) && Number.isFinite(widget.max) && widget.max > widget.min) {
    result.min = widget.min
    result.max = widget.max
  }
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
  const visit = widget => {
    if (widget.field) ids.add(widget.field)
    for (const id of widget.fields ?? []) ids.add(id)
    for (const child of widget.widgets ?? []) visit(child)
  }
  layout.widgets.forEach(visit)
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
