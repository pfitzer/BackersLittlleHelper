import { describe, it, expect } from 'vitest'
import { resolveLiveDirectory } from '../gamePath'

describe('resolveLiveDirectory', () => {
  it('appends StarCitizen\\LIVE to the install root', () => {
    expect(resolveLiveDirectory('E:\\Programme\\Roberts Space Industries'))
      .toBe('E:\\Programme\\Roberts Space Industries\\StarCitizen\\LIVE')
  })

  it('does not duplicate StarCitizen\\LIVE', () => {
    expect(resolveLiveDirectory('E:\\Programme\\Roberts Space Industries\\StarCitizen\\LIVE'))
      .toBe('E:\\Programme\\Roberts Space Industries\\StarCitizen\\LIVE')
  })

  it('appends only LIVE when StarCitizen is already there', () => {
    expect(resolveLiveDirectory('E:\\RSI\\StarCitizen')).toBe('E:\\RSI\\StarCitizen\\LIVE')
  })

  it('ignores trailing separators and case', () => {
    expect(resolveLiveDirectory('E:\\RSI\\starcitizen\\live\\')).toBe('E:\\RSI\\starcitizen\\live')
    expect(resolveLiveDirectory('E:\\RSI\\')).toBe('E:\\RSI\\StarCitizen\\LIVE')
  })

  it('returns an empty string without a directory', () => {
    expect(resolveLiveDirectory('')).toBe('')
    expect(resolveLiveDirectory(undefined)).toBe('')
  })
})
