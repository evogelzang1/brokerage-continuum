// Mirrors src/tools/ into the Centurion embedded copy (app/src/pages/brokerage-continuum/).
// The two trees must stay 1-to-1; the only sanctioned difference is the pdfExport import
// depth inside underwriting/ (the embedded copy sits one folder shallower).
//   node scripts/sync-centurion.mjs          copy + rewrite
//   node scripts/sync-centurion.mjs --check  report drift, exit 1 if any
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs'
import { resolve, dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const SRC = resolve(here, '../src/tools')
const DEST = resolve(here, '../../app/src/pages/brokerage-continuum')
const checkOnly = process.argv.includes('--check')

const STANDALONE_IMPORT = "from '../../lib/pdfExport'"
const CENTURION_IMPORT = "from '../lib/pdfExport'"

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

if (!existsSync(DEST)) {
  console.error(`Centurion copy not found at ${DEST}`)
  process.exit(1)
}

let drift = 0
let written = 0
for (const file of walk(SRC)) {
  const rel = relative(SRC, file).split('\\').join('/')
  const dest = join(DEST, rel)
  let content = readFileSync(file, 'utf8')
  if (rel.startsWith('underwriting/')) content = content.split(STANDALONE_IMPORT).join(CENTURION_IMPORT)
  const current = existsSync(dest) ? readFileSync(dest, 'utf8') : null
  if (current === content) continue
  if (checkOnly) {
    console.log(`DRIFT  ${rel}${current === null ? ' (missing in Centurion)' : ''}`)
    drift++
  } else {
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, content)
    console.log(`SYNCED ${rel}`)
    written++
  }
}

if (checkOnly) {
  console.log(drift === 0 ? 'Centurion copy is 1-to-1.' : `${drift} file(s) drifted. Run: npm run sync:centurion`)
  process.exit(drift === 0 ? 0 : 1)
} else {
  console.log(written === 0 ? 'Nothing to sync; Centurion copy already 1-to-1.' : `${written} file(s) synced to Centurion.`)
}
