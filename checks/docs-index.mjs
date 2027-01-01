// Check repository Markdown without fetching external URLs. The five generated
// copies are verified separately by sync-docs, so link to their sources instead.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHARED_DOCS } from './sync-docs.mjs'

const installed = process.argv[2]
const root = installed ? resolve(installed) : fileURLToPath(new URL('../', import.meta.url))
const repo = 'https://github.com/bradfer/basket-agent/blob/main/'
const index = 'docs/README.md'
const copies = new Set(SHARED_DOCS.map((n) => 'skills/family-shopping/references/' + n + '.md'))
const pages = new Map()
const errors = []
function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name)
    if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
      scan(path)
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      pages.set(relative(root, path), readFileSync(path, 'utf8'))
    }
  }
}
scan(root)
const links = new Map()
for (const [source, content] of pages) {
  const targets = new Set()
  links.set(source, targets)
  const prose = content.replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '')
  for (const [, href] of prose.matchAll(/\]\(([^\s)]+)\)/g)) {
    if (installed && href.startsWith(repo)) continue
    if (!href.startsWith(repo) && /^[a-z]+:/i.test(href)) continue
    const local = href.split(/[?#]/)[0]
    if (!local) continue
    const path = href.startsWith(repo)
      ? resolve(root, local.slice(repo.length))
      : resolve(root, dirname(source), local)
    const target = relative(root, path)
    if (target.startsWith('..') || !existsSync(path)) errors.push(source + ' missing ' + href)
    targets.add(target)
  }
}
if (!pages.has(index)) errors.push('Missing ' + index)
if (!links.get('README.md')?.has(index)) errors.push('Link the documentation index in README.md')
const reached = new Set([index])
for (const source of reached) {
  // Do not let the root README hide gaps in the guide index.
  if (source === 'README.md') continue
  for (const target of links.get(source) ?? []) {
    if (pages.has(target)) reached.add(target)
  }
}
for (const page of pages.keys()) {
  if (!copies.has(page) && !reached.has(page)) errors.push('Unlisted guide: ' + page)
}
if (errors.length) {
  console.error(errors.join('\n'))
  process.exitCode = 1
} else {
  console.log('Documentation index and local file links verified across ' + pages.size + ' pages')
}
