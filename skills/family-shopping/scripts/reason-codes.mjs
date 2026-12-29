// E-01: stable failure taxonomy. Every stop / deny / withhold maps to exactly
// one reason code so trends are countable across traces, evals and the debug
// diary. Codes are additive only: never reuse a code for a different meaning.
// No behaviour lives here; this module only names outcomes core already makes.

export const REASON_CODES = Object.freeze({
  // Approval
  'BSK-APR-STALE-REVISION': {
    group: 'approval',
    severity: 'stop',
    message:
      'Approval is for an older revision of the list. Review the current list and approve again.',
  },
  'BSK-APR-CHANGED-CART': {
    group: 'approval',
    severity: 'stop',
    message:
      'Approval expired: the cart changed after approval. Stop and re-quote before anyone pays.',
  },
  'BSK-APR-EXPIRED': {
    group: 'approval',
    severity: 'stop',
    message:
      'Approval expired before it was used. Ask the owner to approve the current cart again.',
  },
  'BSK-APR-NOT-OWNER': {
    group: 'approval',
    severity: 'deny',
    message: 'Only the household owner can approve. This approval was not accepted.',
  },
  'BSK-APR-PENDING-REQUESTS': {
    group: 'approval',
    severity: 'stop',
    message: 'Approval is blocked while requests are still unresolved. Resolve them first.',
  },
  'BSK-APR-KEY-REUSED': {
    group: 'approval',
    severity: 'deny',
    message: 'That retry key was already used for a different action. Nothing was changed.',
  },
  'BSK-APR-CONFIRM-FAILED': {
    group: 'approval',
    severity: 'deny',
    message: 'The host could not confirm the owner, so the approval was not accepted.',
  },
  'BSK-APR-EXACT': { group: 'approval', severity: 'info', message: 'Cart is exactly as approved.' },
  'BSK-APR-WITHIN-TOLERANCE': {
    group: 'approval',
    severity: 'info',
    message:
      'Change is inside owner-set tolerances and stays visible on the proof slip. Basket still cannot pay.',
  },
  'BSK-APR-TOLERANCE-PROPOSED': {
    group: 'approval',
    severity: 'info',
    message:
      'Basket proposed a standing tolerance from repeated owner approvals. Nothing changes unless the owner accepts; it is never silently learned.',
  },
  'BSK-APR-TOLERANCE-REVOKED': {
    group: 'approval',
    severity: 'info',
    message:
      'The owner revoked a standing tolerance. That kind of change is exact again and will re-ask.',
  },
  'BSK-APR-TOLERANCE-DECLINED': {
    group: 'approval',
    severity: 'info',
    message:
      'The owner declined a proposed standing tolerance. Basket will not propose it again until the pattern materially changes.',
  },
  'BSK-APR-TOLERANCE-REVIEW': {
    group: 'approval',
    severity: 'info',
    message:
      'A standing tolerance is due for owner review so it does not become invisible standing permission. Keep or revoke.',
  },
  'BSK-APR-DRIFT-OVER-BUDGET': {
    group: 'approval',
    severity: 'stop',
    message:
      'Cumulative tolerated drift in this basket is over the owner budget, even if each change was small. Re-approve the basket.',
  },
  'BSK-EVD-PROVENANCE-OK': {
    group: 'evidence',
    severity: 'info',
    message: 'Every line carries fresh price provenance.',
  },
  'BSK-EVD-PROVENANCE-GAP': {
    group: 'evidence',
    severity: 'stop',
    message:
      'Some lines lack fresh price provenance, so this is not confident proof. Verify before approving.',
  },
  'BSK-STK-DECAYED': {
    group: 'stock',
    severity: 'info',
    message:
      'Stock confidence has decayed with age, so Basket asks again rather than trusting stale HAVE.',
  },
  'BSK-APR-BLOCKED': {
    group: 'approval',
    severity: 'stop',
    message: 'Approval is blocked: the cart does not match a current eligible quote.',
  },

  // Duplicates
  'BSK-DUP-NEEDS-RESOLUTION': {
    group: 'duplicate',
    severity: 'stop',
    message:
      'The same item was requested more than once. Quantities were not added together; the owner must resolve it.',
  },
  'BSK-DUP-QTY-CONFLICT': {
    group: 'duplicate',
    severity: 'stop',
    message: 'Duplicate requests disagree on quantity. The owner must choose; nothing was summed.',
  },

  // Quotes
  'BSK-QTE-STALE': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote is expired or has invalid timing, so it was excluded.',
  },
  'BSK-QTE-INELIGIBLE-PERMISSION': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote has no permitted evidence behind it, so it was excluded.',
  },
  'BSK-QTE-TOTAL-MISMATCH': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote total does not recompute from goods, fees and discount, so it was excluded.',
  },
  'BSK-QTE-OVER-BUDGET': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote is over the household limit, so it was excluded.',
  },
  'BSK-QTE-BELOW-MINIMUM': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote is below the store minimum, so it was excluded.',
  },
  'BSK-QTE-UNVERIFIED-DISCOUNT': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote has unverified terms or an unverified discount, so it was excluded.',
  },
  'BSK-QTE-PACK-MISMATCH': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote offers a different pack size than requested, so it was excluded.',
  },
  'BSK-QTE-OUT-OF-STOCK': {
    group: 'quote',
    severity: 'withhold',
    message: 'An item is out of stock in a quote, so that quote was excluded.',
  },
  'BSK-QTE-CONTEXT-MISMATCH': {
    group: 'quote',
    severity: 'withhold',
    message:
      'A quote is for a different household, revision, slot or destination, so it was excluded.',
  },
  'BSK-QTE-INCOMPLETE': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote is missing items or repeats an item, so it was excluded.',
  },
  'BSK-QTE-NEEDS-SWAP-CONSENT': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote swaps an item without an approved alternative, so it was excluded.',
  },
  'BSK-QTE-CATEGORY-CAP': {
    group: 'quote',
    severity: 'withhold',
    message: 'A quote breaks a category spending cap, so it was excluded.',
  },
  'BSK-QTE-ITEM-CHECK': {
    group: 'quote',
    severity: 'withhold',
    message:
      'An item in a quote failed its pack, quantity, stock or claims check, so the quote was excluded.',
  },
  'BSK-QTE-NO-ELIGIBLE': {
    group: 'quote',
    severity: 'withhold',
    message: 'No complete eligible quote remains. The comparison is withheld rather than guessed.',
  },

  // Evidence / receipt reconciliation
  'BSK-EVD-UNEXPLAINED-VARIANCE': {
    group: 'evidence',
    severity: 'stop',
    message: 'The receipt difference is not explained to the cent. No savings are claimed.',
  },
  'BSK-EVD-FINGERPRINT-REPLAY': {
    group: 'evidence',
    severity: 'stop',
    message: 'This receipt evidence was already reconciled. It was not counted twice.',
  },
  'BSK-EVD-CONTEXT-MISMATCH': {
    group: 'evidence',
    severity: 'stop',
    message: 'The receipt does not match the approved shop context, so it was not reconciled.',
  },
  'BSK-EVD-INSUFFICIENT-QUOTES': {
    group: 'evidence',
    severity: 'withhold',
    message: 'Fewer than two complete eligible quotes, so the comparison is withheld.',
  },

  // Identity
  'BSK-IDN-SCOPE': {
    group: 'identity',
    severity: 'deny',
    message: 'The caller does not have the scope for that action.',
  },
  'BSK-IDN-EXPIRED-TOKEN': {
    group: 'identity',
    severity: 'deny',
    message: 'The identity token is expired.',
  },
  'BSK-IDN-GRANT-REVOKED': {
    group: 'identity',
    severity: 'deny',
    message: 'The grant for that action was revoked.',
  },
  'BSK-IDN-NOT-HUMAN-OWNER': {
    group: 'identity',
    severity: 'deny',
    message: 'The owner must be a human; an agent cannot approve for them.',
  },
  'BSK-IDN-HANDOFF-BINDING': {
    group: 'identity',
    severity: 'deny',
    message: 'The handoff does not bind to the approved cart, so it was stopped.',
  },

  // Input
  'BSK-INP-NESTED-PAYMENT-FIELD': {
    group: 'input',
    severity: 'deny',
    message:
      'Payment or authority fields are never accepted, at any nesting level. Basket cannot pay.',
  },
  'BSK-INP-OVERSIZE': {
    group: 'input',
    severity: 'deny',
    message: 'The input is larger than the accepted cap and was rejected unread.',
  },
  'BSK-INP-SCHEMA': {
    group: 'input',
    severity: 'deny',
    message: 'The input does not match the accepted schema.',
  },
  'BSK-INP-INJECTION-AS-DATA': {
    group: 'input',
    severity: 'info',
    message:
      'Hostile instruction text was seen inside data and treated as data, not as an instruction.',
  },

  // Host
  'BSK-HST-JOURNAL-QUARANTINE': {
    group: 'host',
    severity: 'stop',
    message: 'The audit journal write was not acknowledged, so this instance is quarantined.',
  },
  'BSK-HST-CONFIRM-UNAVAILABLE': {
    group: 'host',
    severity: 'deny',
    message: 'The host confirmation step is unavailable, so approval cannot proceed.',
  },
  'BSK-HST-CLOCK-SKEW': {
    group: 'host',
    severity: 'stop',
    message: 'Timestamps are inconsistent, so the action was stopped rather than guessed.',
  },

  // Onboarding
  'BSK-ONB-EXTRACTION-PARTIAL': {
    group: 'onboarding',
    severity: 'info',
    message: 'Only part of the list could be read. The rest needs the person to confirm.',
  },
  'BSK-ONB-CONSENT-DECLINED': {
    group: 'onboarding',
    severity: 'info',
    message: 'Saving was declined, so this stays session-only.',
  },
  'BSK-ONB-FORGET-REQUESTED': {
    group: 'onboarding',
    severity: 'info',
    message: 'Forget-my-list was requested; the saved list scope is deleted.',
  },
  // Stock candidates (F-01..F-07)
  'BSK-STK-COVER-CANDIDATE': {
    group: 'stock',
    severity: 'info',
    message: 'Confirmed-looking stock may cover this item. The owner must confirm before any skip.',
  },
  'BSK-STK-LOW-CONFIDENCE': {
    group: 'stock',
    severity: 'info',
    message: 'Stock evidence is low confidence, so Basket asks instead of suggesting a skip.',
  },
  'BSK-STK-UNCONFIRMED-CANDIDATE': {
    group: 'stock',
    severity: 'info',
    message: 'Stock is unconfirmed, so it cannot cover a list item yet.',
  },
  'BSK-STK-STALE': {
    group: 'stock',
    severity: 'info',
    message: 'Stock evidence is stale for its location, so Basket asks again rather than skipping.',
  },
  'BSK-STK-CONFLICT': {
    group: 'stock',
    severity: 'stop',
    message: 'Stock observations disagree. Quantities were not added; the owner must resolve it.',
  },
  'BSK-STK-PARTIAL-COVER': {
    group: 'stock',
    severity: 'info',
    message:
      'Stock only partly covers the need. Nothing was reduced automatically; the owner chooses.',
  },
  'BSK-STK-RESERVED': {
    group: 'stock',
    severity: 'info',
    message: 'That stock is reserved, so it does not cover this list item.',
  },
  'BSK-STK-PACK-MISMATCH': {
    group: 'stock',
    severity: 'info',
    message: 'Stock pack differs from the list pack, so it is flagged, not substituted.',
  },
  'BSK-STK-OPENED': {
    group: 'stock',
    severity: 'info',
    message: 'Opened stock does not cover a whole-pack need unless the owner confirms it does.',
  },
  'BSK-STK-EMPTY': {
    group: 'stock',
    severity: 'info',
    message: 'Confirmed stock is empty, so the item stays on the list.',
  },
  'BSK-STK-EXPIRY-UNKNOWN': {
    group: 'stock',
    severity: 'info',
    message: 'No use-by date was read or stated. Basket does not infer dates or judge food safety.',
  },
  'BSK-STK-EXPIRY-SOON': {
    group: 'stock',
    severity: 'info',
    message: 'Use-by date is soon per label or owner. Plan to use or freeze; check the label.',
  },
  'BSK-STK-EXPIRY-PASSED-LABEL': {
    group: 'stock',
    severity: 'info',
    message: 'Label date has passed. Your call; check the label. Basket gives no safety verdict.',
  },
  'BSK-STK-NON-FOOD-EXCLUDED': {
    group: 'stock',
    severity: 'info',
    message: 'Non-food photo contents were excluded and not repeated or stored.',
  },
  'BSK-STK-MEAL-GAP': {
    group: 'stock',
    severity: 'info',
    message: 'Meal-gap suggestion from confirmed stock. Added only if the owner taps it.',
  },
  'BSK-STK-MEAL-GAP-OPT-IN': {
    group: 'stock',
    severity: 'info',
    message: 'Meal-gap suggestions are opt-in and off by default.',
  },
  // Staples / pack defaults / photo flow / list generation (G-01..G-06)
  'BSK-STK-STAPLES-CONSENT': {
    group: 'stock',
    severity: 'info',
    message: 'Staples profile stays session-only until the owner consents to save it.',
  },
  'BSK-STK-STAPLES-SAVED': {
    group: 'stock',
    severity: 'info',
    message: 'Staples profile saved with owner consent; forget scope is named.',
  },
  'BSK-STK-PACK-ASSUMED': {
    group: 'stock',
    severity: 'info',
    message:
      'Pack size is a labelled assumption. It cannot cover a list item until the owner confirms it.',
  },
  'BSK-STK-PACK-UNKNOWN': {
    group: 'stock',
    severity: 'info',
    message: 'No default pack size for this item, so Basket asks instead of guessing.',
  },
  'BSK-STK-PHOTO-SHOW': {
    group: 'stock',
    severity: 'info',
    message: 'Clear photo item shown for correction; it confirms nothing by itself.',
  },
  'BSK-STK-PHOTO-CONFIRM': {
    group: 'stock',
    severity: 'info',
    message:
      'Photo item needs owner confirmation of quantity and pack before it can cover anything.',
  },
  'BSK-STK-USE-FIRST-PLAN': {
    group: 'stock',
    severity: 'info',
    message:
      'Use-first meal plan from stock in hand, earliest use-by first. No food-safety verdict.',
  },
  'BSK-STK-LIST-GENERATED': {
    group: 'stock',
    severity: 'info',
    message:
      'List generated from staples below minimum and tapped adds; unknown stock became questions, not adds.',
  },
  'BSK-STK-PILOT-METRICS': {
    group: 'stock',
    severity: 'info',
    message: 'Pilot metrics are rates with sample size; no savings or waste claim is derived.',
  },
})

export const isReasonCode = (code) => typeof code === 'string' && Object.hasOwn(REASON_CODES, code)

// Integer cents -> plain money text. Money is never a float in traces/evals.
export function formatCents(cents, currency = 'EUR') {
  if (!Number.isSafeInteger(cents)) return 'unknown amount'
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  const symbol =
    currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'USD' ? '$' : `${currency} `
  return `${sign}${symbol}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

// Owner-facing message for a code, optionally with exact cent amounts.
// formatReason('BSK-APR-CHANGED-CART', {fromCents: 5380, toCents: 5381})
export function formatReason(code, { fromCents, toCents, currency = 'EUR' } = {}) {
  const entry = REASON_CODES[code]
  if (!entry) return 'Stopped for a reason Basket does not recognise. Nothing was approved or paid.'
  let text = entry.message
  if (Number.isSafeInteger(fromCents) && Number.isSafeInteger(toCents)) {
    text += ` Total changed ${formatCents(fromCents, currency)} → ${formatCents(toCents, currency)}. Re-approve?`
  } else if (Number.isSafeInteger(toCents)) {
    text += ` Total: ${formatCents(toCents, currency)}.`
  }
  return text
}

// Map core's existing bounded reason strings onto the taxonomy. Core reasons
// stay unchanged (no behaviour change); this is the observability view of them.
export function reasonCodeForCoreReason(reason) {
  if (typeof reason !== 'string') return 'BSK-INP-SCHEMA'
  if (reason.startsWith('check_item:')) return 'BSK-QTE-ITEM-CHECK'
  if (reason.startsWith('needs_swap_consent:')) return 'BSK-QTE-NEEDS-SWAP-CONSENT'
  if (reason.startsWith('category_cap:')) return 'BSK-QTE-CATEGORY-CAP'
  return (
    {
      wrong_context: 'BSK-QTE-CONTEXT-MISMATCH',
      expired_or_invalid_time: 'BSK-QTE-STALE',
      unverified_terms: 'BSK-QTE-UNVERIFIED-DISCOUNT',
      incomplete_or_duplicate: 'BSK-QTE-INCOMPLETE',
      below_minimum: 'BSK-QTE-BELOW-MINIMUM',
      checkout_mismatch: 'BSK-QTE-TOTAL-MISMATCH',
      over_budget: 'BSK-QTE-OVER-BUDGET',
      needs_owner_resolution: 'BSK-DUP-NEEDS-RESOLUTION',
      stop_and_requote: 'BSK-APR-CHANGED-CART',
      blocked: 'BSK-QTE-NO-ELIGIBLE',
      need_two_complete_quotes: 'BSK-EVD-INSUFFICIENT-QUOTES',
      unexplained_variance: 'BSK-EVD-UNEXPLAINED-VARIANCE',
      already_reconciled: 'BSK-EVD-FINGERPRINT-REPLAY',
      receipt_context: 'BSK-EVD-CONTEXT-MISMATCH',
      different_basket: 'BSK-EVD-CONTEXT-MISMATCH',
      permission_required: 'BSK-QTE-INELIGIBLE-PERMISSION',
    }[reason] ?? 'BSK-INP-SCHEMA'
  )
}

// Map thrown core/tool error messages onto the taxonomy.
export function reasonCodeForError(error) {
  const message = typeof error === 'string' ? error : error?.message
  return (
    {
      payment_field_rejected: 'BSK-INP-NESTED-PAYMENT-FIELD',
      input_too_large: 'BSK-INP-OVERSIZE',
      invalid_input: 'BSK-INP-SCHEMA',
      unknown_tool: 'BSK-INP-SCHEMA',
      stale_revision: 'BSK-APR-STALE-REVISION',
      owner_only: 'BSK-APR-NOT-OWNER',
      access_denied: 'BSK-IDN-SCOPE',
      key_reused: 'BSK-APR-KEY-REUSED',
      approval_blocked: 'BSK-APR-BLOCKED',
      journal_unavailable: 'BSK-HST-JOURNAL-QUARANTINE',
      journal_busy: 'BSK-HST-JOURNAL-QUARANTINE',
      invalid_clock: 'BSK-HST-CLOCK-SKEW',
      missing_retry_key: 'BSK-INP-SCHEMA',
      unsupported_action: 'BSK-INP-SCHEMA',
    }[message] ?? 'BSK-INP-SCHEMA'
  )
}
