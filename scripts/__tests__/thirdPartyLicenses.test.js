import { describe, it, expect } from 'vitest'
import { groupByText, isLicenseFile, npmPackages, render, rustPackages } from '../thirdPartyLicenses.mjs'

describe('isLicenseFile', () => {
  it('finds licence files and not source files', () => {
    for (const name of ['LICENSE', 'LICENSE-MIT', 'LICENSE-APACHE', 'LICENSE.md', 'license.txt', 'COPYING', 'NOTICE', 'UNLICENSE']) {
      expect(isLicenseFile(name), name).toBe(true)
    }
    for (const name of ['license.rs', 'licenses.json', 'Cargo.toml', 'README.md', 'license_check.js']) {
      expect(isLicenseFile(name), name).toBe(false)
    }
  })
})

describe('rustPackages', () => {
  const pkg = (name, extra = {}) => ({ id: name, name, version: '1.0.0', license: 'MIT', manifest_path: `C:\\reg\\${name}-1.0.0\\Cargo.toml`, ...extra })
  const metadata = {
    packages: [pkg('app'), pkg('normal'), pkg('deep'), pkg('builder'), pkg('tester'), pkg('sdk', { source: 'git+https://github.com/cig-oss/starcitizen-sdk?tag=sc-5.0.5#abc' })],
    resolve: {
      root: 'app',
      nodes: [
        { id: 'app', deps: [
          { pkg: 'normal', dep_kinds: [{ kind: null }] },
          { pkg: 'builder', dep_kinds: [{ kind: 'build' }] },
          { pkg: 'tester', dep_kinds: [{ kind: 'dev' }] },
          { pkg: 'sdk', dep_kinds: [{ kind: null }] }
        ] },
        { id: 'normal', deps: [{ pkg: 'deep', dep_kinds: [{ kind: null }] }] },
        { id: 'deep', deps: [{ pkg: 'app', dep_kinds: [{ kind: null }] }] },
        { id: 'builder', deps: [] },
        { id: 'tester', deps: [] },
        { id: 'sdk', deps: [] }
      ]
    }
  }

  it('follows normal dependencies only, without the root, and can leave packages out', () => {
    const names = rustPackages(metadata, { exclude: p => p.source?.includes('starcitizen-sdk') }).map(p => p.name).sort()

    expect(names).toEqual(['deep', 'normal'])
    expect(rustPackages(metadata).map(p => p.name).sort()).toEqual(['deep', 'normal', 'sdk'])
  })

  it('takes the directory from the manifest path', () => {
    expect(rustPackages(metadata).find(p => p.name === 'normal').dir).toBe('C:\\reg\\normal-1.0.0')
  })
})

describe('npmPackages', () => {
  it('lists production packages only', () => {
    const lock = {
      packages: {
        '': { name: 'app' },
        'node_modules/vue': { version: '3.0.0', license: 'MIT' },
        'node_modules/@tauri-apps/api': { version: '2.0.0', license: 'Apache-2.0 OR MIT' },
        'node_modules/eslint': { version: '9.0.0', license: 'MIT', dev: true },
        'node_modules/fsevents': { version: '1.0.0', license: 'MIT', devOptional: true },
        'node_modules/vue/node_modules/nested': { version: '1.0.0' }
      }
    }

    const found = npmPackages(lock)
    expect(found.map(p => p.name).sort()).toEqual(['@tauri-apps/api', 'nested', 'vue'])
    expect(found.find(p => p.name === 'nested').license).toBe('unknown')
    expect(found.find(p => p.name === 'vue').dir).toBe('node_modules/vue')
  })
})

describe('groupByText and render', () => {
  const a = { ecosystem: 'Rust', name: 'a', version: '1', license: 'MIT', repository: '' }
  const b = { ecosystem: 'npm', name: 'b', version: '2', license: 'MIT', repository: 'https://example.org/b' }
  const c = { ecosystem: 'Rust', name: 'c', version: '3', license: 'ISC', repository: '' }
  const d = { ecosystem: 'Rust', name: 'd', version: '4', license: 'MIT', repository: '' }
  const texts = { a: ['MIT text\r\n'], b: ['MIT text'], c: ['ISC text'], d: [] }

  it('puts packages with the same text together, ignoring line ending differences, and reports missing files', () => {
    const { groups, missing } = groupByText([a, b, c, d], pkg => texts[pkg.name])

    expect(groups).toHaveLength(2)
    expect(groups[0].packages.map(p => p.name)).toEqual(['a', 'b'])
    expect(groups[0].body).toBe('MIT text')
    expect(missing.map(p => p.name)).toEqual(['d'])
  })

  it('renders every package with its licence and every text once', () => {
    const output = render(groupByText([a, b, c, d], pkg => texts[pkg.name]))

    expect(output).toContain('Licence text 1 of 2')
    expect(output.match(/MIT text/g)).toHaveLength(1)
    expect(output).toContain('- a 1 (Rust, MIT)')
    expect(output).toContain('- b 2 (npm, MIT) https://example.org/b')
    expect(output).toContain('Packages without a licence file')
    expect(output).toContain('- d 4 (Rust, MIT)')
    expect(output).toContain('not affiliated with, endorsed or')
  })
})
