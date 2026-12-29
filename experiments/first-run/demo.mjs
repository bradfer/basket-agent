import { createFirstRun, parseHold, renderSlip } from './first-run.mjs'
const r = createFirstRun()
console.log('1) Paste/photo/voice staples (no login): milk, eggs, bread, coffee')
r.ingest({ kind: 'paste', text: 'milk, eggs, bread, coffee' })
console.log('2)', r.proposeProfile().prompt)
r.consentSave(true)
console.log('   Owner said yes -> profile saved. (No = nothing saved.)')
r.addHold(parseHold('leave coffee to me Saturday'))
console.log('3) Hold: "leave coffee to me Saturday" -> excluded, visible uncovered')
console.log(renderSlip(r.slip()))
console.log(
  `Elapsed: ${r.elapsedMs()}ms (target <60s human time; measure completion/turns/catches in pilot)`,
)
