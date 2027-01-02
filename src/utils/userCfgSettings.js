/**
 * The USER.cfg settings the app offers.
 *
 * Sources: the Star Citizen wiki console command reference (sys_maxFps, sys_maxIdleFps, r_VSync,
 * r_MotionBlur, r_DisplayInfo) and the official starcitizen-sdk telemetry documentation (all
 * `server.game.telemetry.*` and `grpc.client.server.*` variables). The game may ignore variables
 * that are not whitelisted in release builds.
 *
 * Deliberately not offered: Con_Restricted (unlocks restricted console commands).
 *
 * type: 'toggle' (0/1), 'select' (options), 'number' (min/max) or 'passphrase'.
 * `default` is the game default; `initial` (optional) is the value preselected when the user
 * switches the setting on. A setting that is switched off is not written at all.
 */
export const USER_CFG_SETTINGS = [
  { key: 'sys_maxFps', group: 'performance', type: 'number', min: 10, max: 99999, default: '99999', i18n: 'maxFps' },
  { key: 'sys_maxIdleFps', group: 'performance', type: 'number', min: 1, max: 99999, default: '60', i18n: 'maxIdleFps' },
  { key: 'r_VSync', group: 'graphics', type: 'toggle', default: '1', i18n: 'vsync' },
  { key: 'r_MotionBlur', group: 'graphics', type: 'select', options: ['0', '1', '2'], default: '1', i18n: 'motionBlur' },
  { key: 'r_DisplayInfo', group: 'debug', type: 'select', options: ['0', '1', '2'], default: '0', i18n: 'displayInfo' },
  { key: 'server.game.telemetry.enabled', group: 'telemetry', type: 'toggle', default: '0', initial: '1', i18n: 'telemetryEnabled' },
  { key: 'server.game.telemetry.passphrase', group: 'telemetry', type: 'passphrase', default: '', i18n: 'telemetryPassphrase' },
  { key: 'server.game.telemetry.stream.interval.ms', group: 'telemetry', type: 'number', min: 10, max: 5000, default: '50', i18n: 'telemetryInterval' },
  { key: 'server.game.telemetry.debug.displayinfo', group: 'telemetry', type: 'toggle', default: '0', i18n: 'telemetryDebug' },
  { key: 'server.game.telemetry.trigger.actions.enabled', group: 'telemetry', type: 'toggle', default: '0', i18n: 'telemetryActions' },
  { key: 'grpc.client.server.external', group: 'telemetry', type: 'toggle', default: '0', i18n: 'telemetryExternal', risky: true },
  { key: 'grpc.client.server.port', group: 'telemetry', type: 'number', min: 1024, max: 65535, default: '2942', i18n: 'telemetryPort' }
]

/** Value a setting gets in the form when it is not set in the file. */
export function initialValue(setting) {
  if (setting.type === 'passphrase') return generatePassphrase()
  return setting.initial ?? setting.default
}

export const USER_CFG_GROUPS = ['performance', 'graphics', 'debug', 'telemetry']

const PASSPHRASE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

/** Random passphrase (printable ASCII, well below the 128 character limit). */
export function generatePassphrase(length = 24, cryptoSource = globalThis.crypto) {
  const bytes = cryptoSource.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, b => PASSPHRASE_CHARS[b % PASSPHRASE_CHARS.length]).join('')
}

/**
 * Validates a value for a setting.
 * @returns {string|null} an i18n error key suffix, or null if the value is valid
 */
export function validateSetting(setting, value) {
  const text = String(value ?? '')
  switch (setting.type) {
    case 'toggle':
      return text === '0' || text === '1' ? null : 'invalidValue'
    case 'select':
      return setting.options.includes(text) ? null : 'invalidValue'
    case 'number': {
      if (!/^\d+$/.test(text)) return 'invalidNumber'
      const n = Number(text)
      return n >= setting.min && n <= setting.max ? null : 'outOfRange'
    }
    case 'passphrase':
      if (text.length === 0 || text.length > 128) return 'invalidPassphrase'
      // printable ASCII, no space at either end
      if (!/^[\x20-\x7E]+$/.test(text) || text !== text.trim()) return 'invalidPassphrase'
      return null
    default:
      return null
  }
}

/** Console commands (without `=`) to paste into the in-game console. */
export function toConsoleCommands(entries) {
  return entries.map(({ key, value }) => `${key} ${value}`).join('\n')
}
