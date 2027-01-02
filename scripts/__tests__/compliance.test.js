import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { buildInstallerLicense } from '../installerLicense.mjs'

const root = resolve(__dirname, '../..')
const read = path => readFileSync(resolve(root, path), 'utf8').replace(/\r\n/g, '\n')
const config = JSON.parse(read('src-tauri/tauri.conf.json'))

describe('licence files in the installer and the bundle', () => {
  it('the installer licence text is the current build of LICENSE and the SDK licence, and plain ASCII', () => {
    // run `npm run licenses:installer` after changing LICENSE or the SDK licence
    const installer = read('licenses/installer-license.txt')

    expect(installer).toBe(buildInstallerLicense({ mit: read('LICENSE'), sdk: read('licenses/starcitizen-sdk/LICENSE') }))
    expect(/[^\x00-\x7f]/.test(installer)).toBe(false)
    expect(installer).toContain('unofficial')
  })

  it('the bundle config points at that text (shown by the MSI and the NSIS installer)', () => {
    const file = resolve(root, 'src-tauri', config.bundle.licenseFile)

    expect(file).toBe(resolve(root, 'licenses/installer-license.txt'))
    expect(existsSync(file)).toBe(true)
    expect(config.bundle.license).toBe('MIT')
  })

  it('every bundled resource exists, and the licences are installed under licenses/', () => {
    const resources = config.bundle.resources

    for (const source of Object.keys(resources)) {
      expect(existsSync(resolve(root, 'src-tauri', source)), source).toBe(true)
    }
    expect(Object.values(resources).sort()).toEqual([
      'licenses/LICENSE',
      'licenses/THIRD_PARTY_LICENSES.txt',
      'licenses/THIRD_PARTY_NOTICES.md',
      'licenses/starcitizen-sdk/LICENSE',
      'licenses/starcitizen-sdk/NOTICE'
    ])
  })

  it('the bundled SDK licence files are the ones the About dialog shows', () => {
    const resources = config.bundle.resources
    expect(resources['../licenses/starcitizen-sdk/LICENSE']).toBe('licenses/starcitizen-sdk/LICENSE')
    expect(dirname(resources['../licenses/starcitizen-sdk/NOTICE'])).toBe('licenses/starcitizen-sdk')
  })

  it('the combined third-party licence file exists and says what it covers', () => {
    const text = read('THIRD_PARTY_LICENSES.txt')

    expect(text).toContain('Third-party licences of Backers Little Helper')
    expect(text).toContain('not affiliated with, endorsed or')
    expect(text).toMatch(/- serde \d/)
    expect(text).toMatch(/- vue \d/)
  })
})
