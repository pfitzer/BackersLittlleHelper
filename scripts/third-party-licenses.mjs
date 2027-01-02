// Usage: node scripts/third-party-licenses.mjs   (or: npm run licenses:third-party)
// Needs `cargo` and the sources of the crates (cargo fetch / a build) and `npm ci`.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { groupByText, isLicenseFile, npmPackages, render, rustPackages } from './thirdPartyLicenses.mjs'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const TARGET = 'x86_64-pc-windows-msvc'

const metadata = JSON.parse(
  execFileSync('cargo', ['metadata', '--format-version', '1', '--manifest-path', join(root, 'src-tauri/Cargo.toml'), '--filter-platform', TARGET], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024
  })
)
const isSdk = pkg => typeof pkg.source === 'string' && pkg.source.includes('cig-oss/starcitizen-sdk')
const rust = rustPackages(metadata, { exclude: isSdk })
const npm = npmPackages(JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')))

const readTexts = pkg => {
  const dir = pkg.ecosystem === 'npm' ? join(root, pkg.dir) : pkg.dir
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && isLicenseFile(entry.name))
    .map(entry => readFileSync(join(dir, entry.name), 'utf8'))
}

const all = [...rust, ...npm]
const unreadable = all.filter(pkg => !existsSync(pkg.ecosystem === 'npm' ? join(root, pkg.dir) : pkg.dir))
if (unreadable.length) {
  console.error(`Sources missing for ${unreadable.length} packages (run cargo fetch and npm ci), for example ${unreadable[0].name}`)
  process.exit(1)
}
const result = groupByText(all, readTexts)
writeFileSync(join(root, 'THIRD_PARTY_LICENSES.txt'), render(result), 'utf8')
console.log(`${rust.length} Rust crates, ${npm.length} npm packages, ${result.groups.length} licence texts, ${result.missing.length} without a licence file`)
