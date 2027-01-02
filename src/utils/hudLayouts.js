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
 * `direction` is `horizontal` (widgets left to right, the default for the built-in HUDs: HUDs are
 * wide and low) or `vertical` (top to bottom, the default when the entry has no direction). Use
 * `column` to stack widgets inside a horizontal layout.
 *
 * Widget types: value, bar, ring (round gauge), body (figure filled by a ratio), pulse (heart
 * line), thermo (thermometer with the catalog limits as bands; optional "min"/"max"), warning
 * (optional "text", "invert" to warn when the value is false), compass, chips, log, contract
 * (the tracked contract, no field), lamps (a lamp per field: annunciators, IFCS switches, bools;
 * "fields" like chips), shield (the four shield faces: "fields" are exactly front, back, left,
 * right), silhouette (own generic ship drawing filled by the hull with the shield faces around it:
 * "fields" are exactly hull, front, back, left, right, ship name, vehicle type), row (up to 4 widgets side by side) and column (up to 10
 * widgets stacked; may hold rows). Rows and columns are not nested in rows.
 *
 * Fields are ids of the SDK field catalog. Scale and opacity are not part of the layout: they
 * belong to the window and are saved in huds.json.
 */

export const LAYOUT_FILE = 'hud-layouts.json'

export const WIDGET_TYPES = ['value', 'bar', 'ring', 'body', 'pulse', 'thermo', 'warning', 'compass', 'chips', 'log', 'contract', 'lamps', 'shield', 'silhouette', 'row', 'column']

const SINGLE_FIELD_TYPES = ['value', 'bar', 'ring', 'body', 'pulse', 'thermo', 'warning', 'compass', 'log']
const MAX_ROW_WIDGETS = 4
const MAX_COLUMN_WIDGETS = 10
const MAX_LAMPS = 12

export const DIRECTIONS = ['horizontal', 'vertical']
const MAX_WIDGETS = 40
const DEFAULT_LOG_ENTRIES = 5

const FLIGHT_LAYOUT = {
  direction: 'horizontal',
  widgets: [
    {
      type: 'column',
      widgets: [
        { type: 'chips', fields: ['veh_name', 'master_mode'] },
        { type: 'value', field: 'speed' },
        { type: 'row', widgets: [{ type: 'value', field: 'alt' }, { type: 'value', field: 'radar_alt' }] },
        { type: 'row', widgets: [{ type: 'value', field: 'vsi' }, { type: 'value', field: 'g_current' }] }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'compass', field: 'heading' },
        { type: 'chips', fields: ['gear', 'vtol', 'is_landed'] }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'silhouette', fields: ['hull', 'shield_front', 'shield_back', 'shield_left', 'shield_right', 'veh_name', 'veh_type'] }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'bar', field: 'h2_fuel' },
        { type: 'bar', field: 'qt_fuel' },
        { type: 'bar', field: 'boost_reserves' },
        { type: 'lamps', fields: ['ifcs_coupled', 'ifcs_esp', 'ifcs_cruise', 'ifcs_speed_limiter'] }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'chips', fields: ['qt_state', 'qt_dest'] },
        { type: 'row', widgets: [{ type: 'value', field: 'qt_eta' }, { type: 'value', field: 'qt_dist' }] },
        { type: 'warning', field: 'ann_misl', text: 'MISSILE' },
        { type: 'lamps', fields: ['ann_pwr', 'ann_wpn', 'ann_thr', 'ann_shld', 'ann_cool', 'ann_qdrv', 'ann_radr', 'ann_prox', 'ann_hit', 'ann_misl'] }
      ]
    }
  ]
}

const POWER_LAMPS = ['pwr_plants', 'pwr_engines', 'pwr_weapons', 'pwr_coolers', 'pwr_shields', 'pwr_sensors', 'pwr_life_support']
const ANNUNCIATOR_LAMPS = ['ann_pwr', 'ann_thr', 'ann_cool', 'ann_shld', 'ann_prox', 'ann_hit']

// The telemetry has no rock, laser or cargo data: the mining HUD shows the ship and the way home
const MINING_LAYOUT = {
  direction: 'horizontal',
  widgets: [
    {
      type: 'column',
      widgets: [
        { type: 'chips', fields: ['veh_name', 'operator_mode'] },
        { type: 'value', field: 'location' },
        { type: 'value', field: 'location_system' },
        { type: 'row', widgets: [{ type: 'value', field: 'speed' }, { type: 'value', field: 'alt' }] }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'silhouette', fields: ['hull', 'shield_front', 'shield_back', 'shield_left', 'shield_right', 'veh_name', 'veh_type'] }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'bar', field: 'qt_fuel' },
        { type: 'bar', field: 'h2_fuel' },
        { type: 'row', widgets: [{ type: 'value', field: 'qt_eta' }, { type: 'value', field: 'qt_dist' }] },
        { type: 'value', field: 'uec' }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'lamps', fields: POWER_LAMPS },
        { type: 'lamps', fields: ANNUNCIATOR_LAMPS },
        { type: 'warning', field: 'ann_hit', text: 'HIT' }
      ]
    },
    { type: 'contract' }
  ]
}

// Salvage: hull and proximity matter most, the ship is often close to wrecks
const SALVAGE_LAYOUT = {
  direction: 'horizontal',
  widgets: [
    {
      type: 'column',
      widgets: [
        { type: 'chips', fields: ['veh_name', 'operator_mode'] },
        { type: 'value', field: 'location' },
        { type: 'row', widgets: [{ type: 'value', field: 'speed' }, { type: 'value', field: 'alt' }, { type: 'value', field: 'g_current' }] }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'silhouette', fields: ['hull', 'shield_front', 'shield_back', 'shield_left', 'shield_right', 'veh_name', 'veh_type'] }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'bar', field: 'h2_fuel' },
        { type: 'bar', field: 'boost_reserves' },
        { type: 'bar', field: 'qt_fuel' },
        { type: 'lamps', fields: ['ifcs_coupled', 'ifcs_esp', 'ifcs_speed_limiter'] }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'lamps', fields: POWER_LAMPS },
        { type: 'lamps', fields: ANNUNCIATOR_LAMPS },
        { type: 'warning', field: 'ann_prox', text: 'PROXIMITY' }
      ]
    },
    { type: 'contract' }
  ]
}

const ONFOOT_LAYOUT = {
  direction: 'horizontal',
  widgets: [
    {
      type: 'column',
      widgets: [
        { type: 'chips', fields: ['locomotion', 'jurisdiction'] },
        {
          type: 'row',
          widgets: [
            { type: 'body', field: 'health' },
            { type: 'ring', field: 'oxygen' },
            { type: 'pulse', field: 'heart_rate' }
          ]
        }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'warning', field: 'breathable', text: 'NO AIR', invert: true },
        { type: 'bar', field: 'hunger' },
        { type: 'bar', field: 'thirst' }
      ]
    },
    {
      type: 'column',
      widgets: [
        {
          type: 'row',
          widgets: [
            { type: 'thermo', field: 'body_temp' },
            { type: 'thermo', field: 'ext_temp' }
          ]
        },
        { type: 'value', field: 'ambient_radiation' }
      ]
    },
    {
      type: 'column',
      widgets: [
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
        }
      ]
    },
    { type: 'contract' }
  ]
}

const PREVIEW_LAYOUT = {
  direction: 'horizontal',
  widgets: [
    {
      type: 'column',
      widgets: [
        { type: 'chips', fields: ['locomotion', 'operator_mode'] },
        { type: 'value', field: 'veh_name' },
        { type: 'value', field: 'speed' },
        { type: 'value', field: 'alt' }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'compass', field: 'heading' },
        { type: 'bar', field: 'health' },
        { type: 'bar', field: 'hull' }
      ]
    },
    {
      type: 'column',
      widgets: [
        { type: 'warning', field: 'ann_misl', text: 'MISSILE' },
        { type: 'log', field: 'qt_state', max: 5 }
      ]
    }
  ]
}

export const DEFAULT_LAYOUTS = {
  flight: FLIGHT_LAYOUT,
  mining: MINING_LAYOUT,
  salvage: SALVAGE_LAYOUT,
  onfoot: ONFOOT_LAYOUT,
  preview: PREVIEW_LAYOUT
}

function normalizeWidget(widget, known, inRow = false, inColumn = false) {
  if (!widget || typeof widget !== 'object' || !WIDGET_TYPES.includes(widget.type)) return null
  const isKnown = id => typeof id === 'string' && (!known || known.has(id))

  if (widget.type === 'contract') return { type: 'contract' }
  if (widget.type === 'column') {
    if (inRow || inColumn || !Array.isArray(widget.widgets)) return null
    const widgets = widget.widgets
      .slice(0, MAX_COLUMN_WIDGETS)
      .map(child => normalizeWidget(child, known, false, true))
      .filter(Boolean)
    return widgets.length ? { type: 'column', widgets } : null
  }
  if (widget.type === 'row') {
    if (inRow || !Array.isArray(widget.widgets)) return null
    const widgets = widget.widgets
      .slice(0, MAX_ROW_WIDGETS)
      .map(child => normalizeWidget(child, known, true, inColumn))
      .filter(Boolean)
    return widgets.length ? { type: 'row', widgets } : null
  }

  if (widget.type === 'chips' || widget.type === 'lamps') {
    const fields = Array.isArray(widget.fields) ? widget.fields.filter(isKnown) : []
    return fields.length ? { type: widget.type, fields: fields.slice(0, MAX_LAMPS) } : null
  }
  if (widget.type === 'shield' || widget.type === 'silhouette') {
    // The position of a field is its meaning, so all of them must be there
    const count = widget.type === 'shield' ? 4 : 7
    const valid = Array.isArray(widget.fields) && widget.fields.length === count && widget.fields.every(isKnown)
    return valid ? { type: widget.type, fields: [...widget.fields] } : null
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
  if (!widgets.length) return null
  return { direction: DIRECTIONS.includes(layout.direction) ? layout.direction : 'vertical', widgets }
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
  return DEFAULT_LAYOUTS[id] ?? { direction: 'horizontal', widgets: [] }
}
