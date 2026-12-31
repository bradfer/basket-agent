// Single source of truth for proof counts: checks/proof.json.
// --write regenerates it from a real test + eval run and rewrites the
// proof lines in README.md / PUBLISHING.md, then regenerates the
// capability card. --check re-runs and fails if anything drifted.
// Never hand-type test counts anywhere else.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const read = (name) => readFileSync(new URL(name, root), 'utf8')
const write = (name, s) => writeFileSync(new URL(name, root), s)

export function measureProof(now = new Date()) {
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap'], {
    cwd: fileURLToPath(root),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  const tap = run.stdout ?? ''
  const total = Number(tap.match(/^# tests (\d+)$/m)?.[1])
  const failing = [...tap.matchAll(/^not ok \d+ - (.+)$/gm)].map((m) => m[1])
  // Regenerating proof is how proof-count tests go green again, so they
  // are the only failures allowed here; anything else blocks the update.
  const blocking = failing.filter((name) => !/proof|capability card|trust blocks/i.test(name))
  if (!total || blocking.length) throw Error('test suite not green: ' + blocking.join('; '))
  // Skipped/todo tests are not passed tests; report TAP's own counts.
  const pass = Number(tap.match(/^# pass (\d+)$/m)?.[1])
  const skipped = Number(tap.match(/^# skipped (\d+)$/m)?.[1] ?? 0)
  if (!Number.isSafeInteger(pass) || skipped > 0)
    throw Error(`proof counts unverifiable: pass=${pass} skipped=${skipped}`)
  const evals = JSON.parse(
    execFileSync(process.execPath, ['evals/runner.mjs', '--json'], {
      cwd: fileURLToPath(root),
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }),
  )
  const tier = (name) => `${evals.tiers[name].passed}/${evals.tiers[name].total}`
  return {
    asOf: now.toISOString().slice(0, 10),
    tests: { passed: pass, total, command: 'node --test' },
    evals: {
      command: 'node evals/runner.mjs',
      core: tier('core'),
      adversarial: tier('adversarial'),
      hostSim: `${tier('host-sim')} (simulated, not human time-to-first-value)`,
      frontier: `${tier('frontier')} (tracked, non-blocking)`,
      guardrailBreaches: evals.guardrailBreaches.length,
    },
  }
}

export function proofLine(proof, suffix = '') {
  return (
    `- **Proof (${proof.asOf}):** tests ${proof.tests.passed}/${proof.tests.total} (\`node --test\`); ` +
    `evals core ${proof.evals.core}, adversarial ${proof.evals.adversarial}, ` +
    `host-sim ${proof.evals.hostSim.split(' ')[0]} simulated, frontier ${proof.evals.frontier.split(' ')[0]} tracked, ` +
    `guardrail breaches ${proof.evals.guardrailBreaches} (\`node evals/runner.mjs\`).${suffix}`
  )
}

function applyProof(proof) {
  write('checks/proof.json', JSON.stringify(proof, null, 2) + '\n')
  for (const doc of ['README.md', 'PUBLISHING.md']) {
    const before = read(doc)
    const suffix =
      doc === 'PUBLISHING.md'
        ? ' Clean-environment install evidence: [docs/install-verification.md](docs/install-verification.md) (skills CLI audited and pinned, telemetry disabled; MCP stdio smoke; time to first fictional result).'
        : ''
    const after = before.replace(
      /^- \*\*Proof \(\d{4}-\d{2}-\d{2}\):\*\*.*$/m,
      proofLine(proof, suffix),
    )
    if (after === before && !before.includes(proofLine(proof, suffix)))
      throw Error(`proof line not found in ${doc}`)
    write(doc, after)
  }
  execFileSync(process.execPath, ['checks/capability-card.mjs', '--write'], {
    cwd: fileURLToPath(root),
    stdio: 'inherit',
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2]
  if (mode === '--write') {
    applyProof(measureProof())
    console.log('proof regenerated from a real run')
  } else if (mode === '--check') {
    const stored = JSON.parse(read('checks/proof.json'))
    const fresh = measureProof(new Date(stored.asOf + 'T12:00:00Z'))
    if (JSON.stringify(fresh) !== JSON.stringify(stored)) {
      console.error('proof drift: run node checks/update-proof.mjs --write')
      console.error('stored', JSON.stringify(stored.tests), 'fresh', JSON.stringify(fresh.tests))
      process.exit(1)
    }
    console.log(`proof current: ${stored.tests.passed}/${stored.tests.total}`)
  } else {
    console.log('usage: node checks/update-proof.mjs --write|--check')
  }
}
