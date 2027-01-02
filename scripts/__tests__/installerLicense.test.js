import { describe, it, expect } from 'vitest'
import { buildInstallerLicense, toAscii } from '../installerLicense.mjs'

describe('toAscii', () => {
  it('replaces typographic characters and keeps everything else', () => {
    expect(toAscii('\u201cquoted\u201d it\u2019s a \u2013 dash \u00a3 5')).toBe('"quoted" it\'s a - dash GBP  5')
    expect(toAscii('plain text')).toBe('plain text')
  })

  it('never leaves non-ASCII behind, also for characters it does not know', () => {
    expect(/[^\x00-\x7f]/.test(toAscii('\u00e4\u20ac\u2603'))).toBe(false)
  })
})

describe('buildInstallerLicense', () => {
  it('holds both licence texts, says it is unofficial and is plain ASCII', () => {
    const text = buildInstallerLicense({ mit: 'MIT License\r\n\r\nPermission \u201cgranted\u201d', sdk: 'SDK terms \u2013 all of them' })

    expect(text).toContain('MIT License\n\nPermission "granted"')
    expect(text).toContain('SDK terms - all of them')
    expect(text).toContain('unofficial')
    expect(/[^\x00-\x7f]/.test(text)).toBe(false)
  })
})
