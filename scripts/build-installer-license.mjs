// Usage: node scripts/build-installer-license.mjs   (or: npm run licenses:installer)
// Writes licenses/installer-license.txt (the text of the installers' licence screen) from LICENSE and
// the SDK licence. Run it when one of them changes; a test checks that the file is up to date.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildInstallerLicense } from './installerLicense.mjs'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const read = path => readFileSync(resolve(root, path), 'utf8')
const text = buildInstallerLicense({ mit: read('LICENSE'), sdk: read('licenses/starcitizen-sdk/LICENSE') })
writeFileSync(resolve(root, 'licenses/installer-license.txt'), text, 'utf8')
console.log('licenses/installer-license.txt written')
