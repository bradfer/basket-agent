// E-05: approval/proof timeline — the permission-slip story as one artefact.
//
// planHash binds "what exactly did I approve?" to a sha256 of the canonical
// plan, without storing household text. approvalTimeline turns trace events
// into host-renderable steps; formatTimelineText renders the plain-text slip
// a person can copy into WhatsApp/Notion.
//
// Honest limit: hash-bound and host-held is not tamper-proof and not a
// neutral receipt layer. The slip says so wherever it is shown.
import { hashCanonical, validateTraceEvent } from './trace.mjs'
import { formatCents, formatReason } from './reason-codes.mjs'

// Canonical subset of a cart/recommendation that approval binds to. Raw
// labels (store, destination, slot) enter the hash only; the digest that
// leaves this function reveals none of them. Lines are sorted by id so
// ordering noise cannot change the hash; any item/pack/qty/price/fee/total
// change must.
export function planHash(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) throw Error('invalid_plan')
  const lines = Array.isArray(plan.lines)
    ? plan.lines
        .map((l) => ({ id: l.id, sku: l.sku, pack: l.pack, qty: l.qty, unit: l.unit }))
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    : []
  return hashCanonical({
    store: plan.store ?? null,
    quoteId: plan.quoteId ?? null,
    revision: plan.revision ?? null,
    currency: plan.currency ?? null,
    method: plan.method ?? null,
    destination: plan.destination ?? null,
    household: plan.household ?? null,
    dietaryConstraints: plan.dietaryConstraints ?? null,
    slot: plan.slot ?? null,
    lines,
    fees: plan.fees ?? null,
    discount: plan.discount ?? null,
    total: plan.total ?? null,
    expires: plan.expires ?? null,
  })
}

function summarise(event, currency) {
  const cents = Number.isSafeInteger(event.totalCents)
    ? ` ${formatCents(event.totalCents, currency)}`
    : ''
  const reason = event.reasonCode ? ` (${event.reasonCode})` : ''
  switch (event.type) {
    case 'run.started':
      return `Run started${event.tool ? ` (${event.tool})` : ''}`
    case 'run.completed':
      return `Run completed: ${event.outcome}`
    case 'run.failed':
      return `Run stopped: ${event.outcome}${reason}`
    case 'list.merged':
      return event.needsOwnerResolution
        ? `Requests merged: ${event.duplicateGroups ?? 0} duplicate group(s) flagged, quantities not added — owner must resolve${reason}`
        : `Requests merged: ${event.requestCount ?? 0} request(s), no duplicates`
    case 'quote.evaluated':
      return event.eligible
        ? `Quote ${event.storeAlias ?? ''} eligible, total${cents}`.replace('  ', ' ')
        : `Quote ${event.storeAlias ?? ''} excluded${reason}`.replace('  ', ' ')
    case 'comparison.decided':
      if (event.outcome === 'matches_for_review')
        return (
          `Comparison matches for review: ${event.eligibleCount ?? 0} eligible` +
          `${event.recommendedAlias ? `, recommended ${event.recommendedAlias}` : ''}${cents}` +
          (Number.isSafeInteger(event.spreadCents)
            ? `, next is ${formatCents(event.spreadCents, currency)} more`
            : '')
        )
      return event.recommendedAlias
        ? `Comparison decided: ${event.eligibleCount ?? 0} eligible, recommended ${event.recommendedAlias}${cents}` +
            (Number.isSafeInteger(event.spreadCents)
              ? `, next is ${formatCents(event.spreadCents, currency)} more`
              : '')
        : `Comparison withheld: ${event.eligibleCount ?? 0} eligible${reason}`
    case 'approval.requested':
      return `Approval requested for exact total${cents}`
    case 'approval.granted':
      return `Approved by owner${cents}`
    case 'approval.denied':
      return `Approval denied${reason}`
    case 'approval.revoked':
      return 'Approval revoked by owner'
    case 'approval.expired':
      return `Approval expired: cart changed, stop and re-quote${reason}`
    case 'approval.consumed':
      return 'Approval consumed (one-shot use)'
    case 'evidence.checked':
      return event.explained
        ? `Receipt evidence reconciled, variance ${formatCents(event.varianceCents ?? 0, currency)} fully explained`
        : `Receipt evidence not reconciled${reason}`
    case 'identity.denied':
      return `Identity denied${reason}`
    case 'guardrail.triggered':
      return `Guardrail stopped this${reason}`
    case 'journal.quarantined':
      return `Audit journal quarantined${reason}`
    case 'stock.candidate':
      return `Stock candidates seen: ${event.stockCandidateCount ?? 0}, excluded ${event.stockExcludedCount ?? 0}${reason}`
    case 'stock.confirmed':
      return `Stock confirmed by owner: ${event.stockConfirmedCount ?? 0} item(s)`
    case 'stock.skip_suggested':
      return `Skip suggested from confirmed stock${reason}`
    case 'stock.skip_accepted':
      return 'Skip accepted by owner (undo available)'
    case 'stock.skip_undone':
      return 'Skip undone by owner; item restored'
    case 'stock.prompt':
      return `Stock prompt shown${reason}`
    default:
      return event.type
  }
}

// approvalTimeline(traceEvents) -> [{step, type, actor, summary, cents?,
// hash, revision, ts, reasonCode?}] in seq order. Invalid events throw:
// a timeline built on malformed traces would be false proof.
export function approvalTimeline(events, { currency = 'EUR' } = {}) {
  if (!Array.isArray(events)) throw Error('invalid_trace_events')
  return [...events]
    .sort((a, b) => a.seq - b.seq)
    .map((event) => {
      const { valid, errors } = validateTraceEvent(event)
      if (!valid) throw Error(`invalid_trace_event: ${errors.join('; ')}`)
      const step = {
        step: event.seq,
        type: event.type,
        actor: event.actor,
        summary: summarise(event, currency),
        hash: event.planHash ?? event.inputHash ?? null,
        revision: event.revision,
        ts: event.ts,
        may_pay: false,
      }
      if (Number.isSafeInteger(event.totalCents)) step.cents = event.totalCents
      if (event.reasonCode) step.reasonCode = event.reasonCode
      return step
    })
}

// Plain-text permission slip. Accepts trace events or timeline steps.
export function formatTimelineText(eventsOrSteps, { currency = 'EUR' } = {}) {
  const steps =
    Array.isArray(eventsOrSteps) && eventsOrSteps[0]?.summary
      ? eventsOrSteps
      : approvalTimeline(eventsOrSteps, { currency })
  const lines = ['Basket permission slip (may_pay=false — Basket cannot pay)']
  for (const step of steps) {
    const when = Number.isSafeInteger(step.ts) ? new Date(step.ts).toISOString() : 'unknown time'
    lines.push(
      `${step.step}. [${when}] ${step.summary}` +
        (step.hash ? ` · plan ${step.hash.slice(0, 12)}…` : '') +
        (step.revision !== null && step.revision !== undefined
          ? ` · revision ${step.revision}`
          : ''),
    )
    if (step.reasonCode) lines.push(`   ${formatReason(step.reasonCode, { currency })}`)
  }
  lines.push('Host-held, hash-bound record. Not tamper-proof and not a neutral receipt layer.')
  return lines.join('\n')
}

export const timelineText = formatTimelineText
