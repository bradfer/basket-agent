import { fixture } from './ireland.mjs'
export function sample(now = Date.now()) {
  const batch = fixture(now)
  for (const feed of batch.feeds) feed.evidence = 'checkout'
  const source = batch.feeds[1]
  const date = new Date(now - 7 * 86400000).toISOString()
  const rows = [
    [
      'final-v1',
      'sample',
      source.store,
      date,
      'EUR',
      source.method,
      source.destination,
      source.household,
    ],
    ...source.lines.map((l) => ['item', l.native, l.pack, l.qty, l.unit * l.qty]),
    ['paid', source.fees, source.discount, source.checkout],
  ]
  return { batch, receipt: rows.map((row) => row.join('\t')).join('\n') + '\n' }
}
