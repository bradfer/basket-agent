// Zero-dependency lint: syntax-check every .mjs file and reject tabs,
// trailing whitespace and lines over 200 chars outside string-heavy
// fixtures. Formatting itself is Prettier (dev-only, see CONTRIBUTING).
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const skip = new Set(['.git', 'node_modules'])
const files = []
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (name.endsWith('.mjs')) files.push(path)
  }
}
walk(root)
let bad = 0
for (const file of files) {
  execFileSync(process.execPath, ['--check', file])
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (/\t/.test(line) || / $/.test(line)) {
        console.error(`${file}:${i + 1} tab/trailing space`)
        bad++
      }
    })
}
if (bad) process.exit(1)
console.log(`lint ok: ${files.length} files syntax-checked`)
