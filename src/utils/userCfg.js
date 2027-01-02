/**
 * Helpers for reading and updating Star Citizen's USER.cfg.
 *
 * The file is plain text with one console variable per line (`name = value`). Everything else
 * (comments, unknown variables, blank lines) must survive an edit untouched, so the update works
 * line by line instead of re-serialising a parsed structure.
 */

const MANAGED_HEADER = '-- Managed by Backers Little Helper'

// `name = value`, optionally indented. Lines starting with `--`, `;` or `//` are comments.
const ASSIGNMENT = /^(\s*)([A-Za-z_][\w.]*)(\s*=\s*)(.*?)(\s*)$/

function isComment(line) {
  const trimmed = line.trim()
  return trimmed.startsWith('--') || trimmed.startsWith(';') || trimmed.startsWith('//')
}

function parseLine(line) {
  if (isComment(line)) return null
  const match = ASSIGNMENT.exec(line)
  if (!match) return null
  return { indent: match[1], key: match[2], separator: match[3], value: match[4] }
}

function detectEol(text) {
  return text.includes('\r\n') ? '\r\n' : '\n'
}

/**
 * Returns the active variables of a USER.cfg as a Map (lower-case name -> { key, value }).
 * If a variable appears more than once the last one wins, like in the game.
 */
export function parseUserCfg(text) {
  const values = new Map()
  for (const line of (text || '').split(/\r?\n/)) {
    const parsed = parseLine(line)
    if (parsed) values.set(parsed.key.toLowerCase(), { key: parsed.key, value: parsed.value })
  }
  return values
}

/**
 * Applies changes to the text of a USER.cfg.
 *
 * @param {string} text current file content ('' for a new file)
 * @param {Record<string, string|null>} changes variable name -> new value, or null to remove it
 * @returns {string} the new file content
 */
export function updateUserCfg(text, changes) {
  const source = text || ''
  const eol = detectEol(source)
  const pending = new Map(Object.entries(changes).map(([key, value]) => [key.toLowerCase(), { key, value }]))
  const handled = new Set()

  const lines = source === '' ? [] : source.split(/\r?\n/)
  // A trailing newline produces an empty last element; remember it to restore it later
  const hadTrailingEol = lines.length > 0 && lines[lines.length - 1] === ''
  if (hadTrailingEol) lines.pop()

  const result = []
  for (const line of lines) {
    const parsed = parseLine(line)
    const change = parsed && pending.get(parsed.key.toLowerCase())
    if (!change) {
      result.push(line)
      continue
    }
    handled.add(parsed.key.toLowerCase())
    if (change.value === null) continue // remove the line
    result.push(`${parsed.indent}${parsed.key}${parsed.separator}${change.value}`)
  }

  const additions = [...pending.values()].filter(c => c.value !== null && !handled.has(c.key.toLowerCase()))
  if (additions.length > 0) {
    if (result.length > 0 && result[result.length - 1].trim() !== '') result.push('')
    if (!result.includes(MANAGED_HEADER)) result.push(MANAGED_HEADER)
    for (const { key, value } of additions) result.push(`${key} = ${value}`)
  }

  if (result.length === 0) return ''
  return result.join(eol) + eol
}
