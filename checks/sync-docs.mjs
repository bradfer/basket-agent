// Docs single source (audit 29 Dec 2026): docs/*.md is canonical for the
// five shared documents; skills/family-shopping/references/ copies are
// generated so the installed skill stays self-contained. Link paths that
// only resolve in one location are rewritten during generation.
// --write regenerates copies; --check fails on drift.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
export const SHARED_DOCS = [
  'approval-tolerances',
  'example-week',
  'household-policy',
  'modules',
  'prompt-pack',
]
const HEADER =
  '<!-- Generated from docs/ by checks/sync-docs.mjs. Edit the docs/ copy, then run: node checks/sync-docs.mjs --write -->\n\n'

export function renderReference(name, source) {
  let out = source
  if (name === 'household-policy') {
    out = out.replace(
      '[`examples/household-policy.example.json`](../examples/household-policy.example.json)',
      'the example policy in the full repository (`examples/household-policy.example.json`)',
    )
  }
  if (name === 'modules') {
    out = out
      .replace(
        '[`skills/family-shopping/modules.json`](../skills/family-shopping/modules.json)',
        '[`modules.json`](../modules.json)',
      )
      .replace('See [learning tests](../test/learning.test.mjs) in source. ', '')
  }
  return HEADER + out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2]
  let drift = false
  for (const name of SHARED_DOCS) {
    const source = readFileSync(new URL(`docs/${name}.md`, root), 'utf8')
    const target = new URL(`skills/family-shopping/references/${name}.md`, root)
    const rendered = renderReference(name, source)
    if (mode === '--write') writeFileSync(target, rendered)
    else if (readFileSync(target, 'utf8') !== rendered) {
      drift = true
      console.error(`references/${name}.md drifted from docs/${name}.md`)
    }
  }
  if (drift) {
    console.error('run: node checks/sync-docs.mjs --write')
    process.exit(1)
  }
  console.log(mode === '--write' ? 'reference docs regenerated' : 'reference docs in sync')
}
