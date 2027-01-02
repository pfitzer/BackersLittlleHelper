import { describe, it, expect } from 'vitest'
import { parseUserCfg, updateUserCfg } from '../userCfg'
import { USER_CFG_SETTINGS, generatePassphrase, initialValue, validateSetting, toConsoleCommands } from '../userCfgSettings'

describe('parseUserCfg', () => {
  it('reads active variables and ignores comments', () => {
    const values = parseUserCfg('-- comment\nsys_maxFps = 120\n; other\n  r_VSync=0  \n// x\n')

    expect(values.get('sys_maxfps')).toEqual({ key: 'sys_maxFps', value: '120' })
    expect(values.get('r_vsync').value).toBe('0')
    expect(values.size).toBe(2)
  })

  it('lets the last duplicate win', () => {
    expect(parseUserCfg('a = 1\nA = 2\n').get('a').value).toBe('2')
  })

  it('returns an empty map for empty input', () => {
    expect(parseUserCfg('').size).toBe(0)
    expect(parseUserCfg(undefined).size).toBe(0)
  })
})

describe('updateUserCfg', () => {
  it('creates a new file with a managed header', () => {
    expect(updateUserCfg('', { sys_maxFps: '120' }))
      .toBe('-- Managed by Backers Little Helper\nsys_maxFps = 120\n')
  })

  it('updates values case-insensitively and keeps the original casing and other lines', () => {
    const text = '-- my tweaks\nSYS_MAXFPS = 60\nr_ssdo = 3\n'

    expect(updateUserCfg(text, { sys_maxFps: '144' })).toBe('-- my tweaks\nSYS_MAXFPS = 144\nr_ssdo = 3\n')
  })

  it('removes a variable when the value is null', () => {
    expect(updateUserCfg('a = 1\nb = 2\n', { a: null })).toBe('b = 2\n')
  })

  it('appends missing variables below existing content with a blank line', () => {
    expect(updateUserCfg('r_ssdo = 3\n', { r_VSync: '0' }))
      .toBe('r_ssdo = 3\n\n-- Managed by Backers Little Helper\nr_VSync = 0\n')
  })

  it('does not add the header twice', () => {
    const once = updateUserCfg('', { a: '1' })
    const twice = updateUserCfg(once, { b: '2' })

    expect(twice.match(/Managed by/g)).toHaveLength(1)
    expect(twice).toContain('b = 2')
  })

  it('keeps CRLF line endings', () => {
    expect(updateUserCfg('a = 1\r\n', { a: '2', b: '3' })).toBe('a = 2\r\n\r\n-- Managed by Backers Little Helper\r\nb = 3\r\n')
  })

  it('updates every duplicate of a variable', () => {
    expect(updateUserCfg('a = 1\na = 2\n', { a: '5' })).toBe('a = 5\na = 5\n')
  })

  it('returns an empty string when everything was removed', () => {
    expect(updateUserCfg('a = 1\n', { a: null })).toBe('')
  })
})

describe('userCfgSettings', () => {
  it('has unique keys and valid defaults', () => {
    const keys = USER_CFG_SETTINGS.map(s => s.key.toLowerCase())
    expect(new Set(keys).size).toBe(keys.length)
    for (const s of USER_CFG_SETTINGS.filter(s => s.type !== 'passphrase')) {
      expect(validateSetting(s, s.default), s.key).toBeNull()
    }
  })

  it('preselects telemetry on and a valid generated passphrase when switching on', () => {
    const enabled = USER_CFG_SETTINGS.find(s => s.key === 'server.game.telemetry.enabled')
    const pass = USER_CFG_SETTINGS.find(s => s.type === 'passphrase')

    expect(enabled.default).toBe('0')
    expect(initialValue(enabled)).toBe('1')
    expect(validateSetting(pass, initialValue(pass))).toBeNull()
  })

  it('does not offer Con_Restricted', () => {
    expect(USER_CFG_SETTINGS.some(s => /con_restricted/i.test(s.key))).toBe(false)
  })

  it('validates numbers, selects and passphrases', () => {
    const fps = USER_CFG_SETTINGS.find(s => s.key === 'sys_maxFps')
    const blur = USER_CFG_SETTINGS.find(s => s.key === 'r_MotionBlur')
    const pass = USER_CFG_SETTINGS.find(s => s.type === 'passphrase')

    expect(validateSetting(fps, '144')).toBeNull()
    expect(validateSetting(fps, '5')).toBe('outOfRange')
    expect(validateSetting(fps, 'abc')).toBe('invalidNumber')
    expect(validateSetting(blur, '3')).toBe('invalidValue')
    expect(validateSetting(pass, 'secret123')).toBeNull()
    expect(validateSetting(pass, ' padded ')).toBe('invalidPassphrase')
    expect(validateSetting(pass, '')).toBe('invalidPassphrase')
    expect(validateSetting(pass, 'x'.repeat(129))).toBe('invalidPassphrase')
    expect(validateSetting(pass, 'ümlaut')).toBe('invalidPassphrase')
  })

  it('generates valid, different passphrases', () => {
    const pass = USER_CFG_SETTINGS.find(s => s.type === 'passphrase')
    const a = generatePassphrase()
    const b = generatePassphrase()

    expect(a).toHaveLength(24)
    expect(a).not.toBe(b)
    expect(validateSetting(pass, a)).toBeNull()
  })

  it('formats console commands without an equals sign', () => {
    expect(toConsoleCommands([{ key: 'a.b', value: '1' }, { key: 'c', value: 'x' }])).toBe('a.b 1\nc x')
  })
})
