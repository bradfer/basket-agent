// Basket 60-second first run + DISC-02 holds. Simulation only, synthetic,
// may_pay=false. No login, no live prices, no checkout, no payment path.
import { createHash } from 'node:crypto'

export const FICTIONAL_CATALOG = Object.freeze({
  milk: { label: 'Milk 2L', cents: 219 },
  eggs: { label: 'Eggs 12', cents: 349 },
  bread: { label: 'Wholemeal loaf', cents: 180 },
  rice: { label: 'Rice 1kg', cents: 240 },
  coffee: { label: 'Coffee beans 250g', cents: 800 },
  pasta: { label: 'Pasta 500g', cents: 150 },
  spinach: { label: 'Spinach 200g', cents: 160 },
  yoghurt: { label: 'Yoghurt 500g', cents: 210 },
})
const norm = (s) =>
  String(s)
    .toLowerCase()
    .trim()
    .replace(/[^a-z ]/g, '')
    .replace(/\s+/g, ' ')
const keyOf = (s) => {
  const n = norm(s)
  return Object.keys(FICTIONAL_CATALOG).find((k) => n.includes(k)) || n
}

export function parseStaples(input = {}) {
  const kind = ['paste', 'photo', 'voice'].includes(input.kind) ? input.kind : 'paste'
  // Photo: host supplies candidate labels only; image is never stored here.
  const raw = Array.isArray(input.items)
    ? input.items
    : String(input.text || '').split(/[,\n;]|\band\b/i)
  const seen = new Map()
  for (const r of raw) {
    const label = typeof r === 'string' ? r : r?.label
    if (!label?.trim()) continue
    const key = keyOf(label)
    if (!seen.has(key))
      seen.set(key, {
        key,
        label: FICTIONAL_CATALOG[key]?.label || label.trim(),
        provenance:
          kind === 'photo' ? 'photo candidate, owner to confirm' : `${kind} staples, owner stated`,
        confidence: kind === 'photo' ? (r.confidence ?? 0.7) : 1,
      })
  }
  return [...seen.values()]
}

export function parseHold(text, { member = 'owner', deadline = null } = {}) {
  const m = norm(text).match(
    /leave ([a-z ]+?) to me(?: until| on)? ?(saturday|sunday|monday|tuesday|wednesday|thursday|friday|noon)?/,
  )
  if (!m) return null
  const key = keyOf(m[1])
  return {
    key,
    label: FICTIONAL_CATALOG[key]?.label || m[1].trim(),
    member,
    deadline,
    when: m[2] || null,
    status: 'held',
    fallback: null,
    may_pay: false,
  }
}

export function createFirstRun({ now = () => Date.now() } = {}) {
  const started = now()
  let candidates = [],
    profile = null,
    saved = false,
    hold = null,
    mode = null,
    revision = 0
  const bump = () => {
    revision += 1
  }
  return {
    ingest(input) {
      candidates = parseStaples(input)
      bump()
      return candidates
    },
    proposeProfile() {
      return {
        staples: candidates,
        saved: false,
        prompt: 'Save these as your usuals? Nothing is saved until you say yes.',
      }
    },
    consentSave(yes) {
      saved = yes === true
      profile = saved ? { staples: candidates } : null
      bump()
      return { saved, profile }
    },
    get saved() {
      return saved
    },
    get profile() {
      return profile
    },
    setMode(m, scope = 'this shop only') {
      mode = { mode: m, scope }
      bump()
      return mode
    },
    get mode() {
      return mode
    },
    addHold(h) {
      hold = h
      bump()
      return hold
    },
    get hold() {
      return hold
    },
    slip({ idea = null } = {}) {
      const lines = candidates
        .filter(
          (c) =>
            !(hold && hold.status !== 'released' ? c.key === hold.key : false) &&
            FICTIONAL_CATALOG[c.key],
        )
        .map((c) => ({
          ...c,
          cents: FICTIONAL_CATALOG[c.key].cents,
          priceSource: 'fictional demo catalogue',
        }))
      const totalCents = lines.reduce((a, l) => a + l.cents, 0)
      const uncovered =
        hold && (hold.status === 'held' || hold.status === 'unresolved')
          ? [
              {
                key: hold.key,
                label: hold.label,
                reason: `You're picking up ${hold.key}${hold.when ? ' on ' + hold.when : ''}. Outside this total.`,
              },
            ]
          : []
      const body = {
        lines,
        totalCents,
        uncovered,
        idea,
        revision,
        may_pay: false,
        approval: 'exact total only; any change needs fresh approval',
      }
      body.fingerprint = createHash('sha256')
        .update(JSON.stringify({ lines, totalCents, uncovered, revision }))
        .digest('hex')
        .slice(0, 16)
      return body
    },
    approve(slip, totalCents) {
      if (!slip || slip.revision !== revision)
        return { approved: false, reason: 'stale slip; review a fresh slip', may_pay: false }
      return totalCents === slip.totalCents
        ? { approved: true, fingerprint: slip.fingerprint, may_pay: false }
        : { approved: false, reason: 'total changed; reapprove exact total', may_pay: false }
    },
    expireHold(at) {
      if (hold && hold.deadline && at >= hold.deadline && hold.status === 'held') {
        hold = { ...hold, status: 'unresolved' }
        bump()
      }
      return hold
    },
    resolveHold(action) {
      // explicit only; silence never authorises
      if (!hold) return null
      if (action === 'handled') hold = { ...hold, status: 'handled' }
      else if (action === 'add-usual') {
        hold = { ...hold, status: 'released' }
        if (!candidates.some((c) => c.key === hold.key))
          candidates.push({
            key: hold.key,
            label: hold.label,
            provenance: 'owner released hold',
            confidence: 1,
          })
      } else if (action === 'help-choose') hold = { ...hold, status: 'help-requested' }
      bump()
      return hold
    },
    invalidateForInStorePurchase(key) {
      // T04: duplicate disappears, stale slip invalid
      candidates = candidates.filter((c) => c.key !== key)
      if (hold?.key === key) hold = { ...hold, status: 'handled' }
      bump()
      return { invalidated: true, reason: `${key} bought in store; review a fresh slip` }
    },
    elapsedMs() {
      return now() - started
    },
  }
}

export function renderSlip(slip) {
  const eur = (c) => `€${(c / 100).toFixed(2)}`
  return [
    'Ready to review · fictional shop · no login · may_pay=false',
    ...slip.lines.map((l) => `- ${l.label} ${eur(l.cents)} (${l.provenance}; ${l.priceSource})`),
    `Exact total: ${eur(slip.totalCents)}`,
    ...slip.uncovered.map((u) => `Uncovered: ${u.label} — ${u.reason}`),
    slip.idea ? `Optional idea (not in total): ${slip.idea}` : null,
    'Approve exact total / Mark handled / Help me choose / Add the usual for review',
  ]
    .filter(Boolean)
    .join('\n')
}
