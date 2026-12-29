import { tools } from './tools.mjs'
import { schemas } from './schema.mjs'

const string = { type: 'string' },
  integer = { type: 'integer' },
  no = { const: false }
const list = (items) => ({ type: 'array', items })
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const result = (status, fields = {}) => obj({ status, may_pay: no, ...fields })
const quote = {
  oneOf: [
    obj({ store: string, eligible: no, reason: string }),
    obj({
      store: string,
      eligible: { const: true },
      goods: integer,
      fees: integer,
      discount: integer,
      total: integer,
      swaps: list(obj({ requested: string, offered: string })),
    }),
  ],
}
function planOutput(simulation) {
  const common = {
    currency: string,
    revision: integer,
    quotes: list(quote),
    ...(simulation ? { simulation: { const: true } } : {}),
  }
  return {
    oneOf: [
      result({ const: 'blocked' }, { ...common, next: { const: 'resolve_exclusions' } }),
      result(
        { const: 'owner_review' },
        {
          ...common,
          next: { const: 'show_exact_cart' },
          recommendation: schemas.cart,
          reason: string,
          remaining: integer,
          matched: integer,
          alternative: { oneOf: [{ type: 'null' }, obj({ store: string, difference: integer })] },
        },
      ),
    ],
  }
}
const policyErrors = [
  'invalid_context',
  'invalid_policy',
  'invalid_caps',
  'invalid_id',
  'duplicate_id',
  'invalid_item',
  'invalid_alternatives',
  'invalid_store',
  'duplicate_store',
]
const exclusions = [
  'wrong_context',
  'expired_or_invalid_time',
  'unverified_terms',
  'incomplete_or_duplicate',
  'check_item:<id>',
  'needs_swap_consent:<id>',
  'below_minimum',
  'checkout_mismatch',
  'category_cap:<category>',
  'over_budget',
]

export function catalogue() {
  // Fixed synthetic clock keeps the published document reproducible.
  const at = 1700000000000,
    expires = at + 900000
  const context = {
    household: 'fixture',
    revision: 1,
    currency: 'EUR',
    destination: 'zone',
    method: 'delivery',
    slot: 'Friday',
  }
  const pack = { id: 'milk', qty: 1, pack: '2L' }
  const policy = {
    ...context,
    limit: 7000,
    caps: {},
    items: [{ ...pack, category: 'food', requires: [] }],
  }
  const line = { ...pack, sku: 'milk', unit: 225 }
  const terms = {
    ...context,
    store: 'Fixture Market',
    quoteId: 'q1',
    expires,
    fees: 350,
    discount: 0,
  }
  const quotes = [
    {
      ...terms,
      at,
      minimum: 0,
      basis: 'goods_before_discount',
      discountVerified: false,
      checkout: 575,
      lines: [{ ...line, claims: [], stock: true }],
    },
  ]
  const cart = { ...terms, total: 575, lines: [line] }
  const requests = ['a', 'b'].map((actor) => ({ ...pack, actor, requestId: 'request-' + actor }))
  const blocks = {
    demo_shop: {
      evidence: ['bundled fictional basket'],
      outputSchema: planOutput(true),
      fixture: { input: {}, status: 'owner_review', total: 5380 },
    },
    merge_requests: {
      evidence: ['caller-supplied contributor requests'],
      errors: ['invalid_requestId', 'duplicate_requestId', 'invalid_request'],
      outputSchema: result(
        { enum: ['draft', 'needs_owner_resolution'] },
        {
          groups: list(
            obj({ id: string, conflict: { type: 'boolean' }, requests: schemas.requests }),
          ),
        },
      ),
      fixture: { input: { requests }, status: 'needs_owner_resolution' },
    },
    plan_my_shop: {
      evidence: ['caller policy', 'fresh complete quotes'],
      errors: policyErrors,
      exclusions,
      outputSchema: planOutput(false),
      fixture: { input: { policy, quotes }, status: 'owner_review', total: 575 },
    },
    review_my_shop: {
      evidence: ['caller policy', 'fresh complete quotes', 'exact returned cart'],
      errors: policyErrors,
      outputSchema: result({ enum: ['matches_for_review', 'stop_and_requote'] }),
      fixture: {
        input: { policy, quotes, cart },
        status: 'matches_for_review',
        changedStatus: 'stop_and_requote',
      },
    },
  }
  return {
    catalogueVersion: '1.3.0',
    moduleResource: 'basket://modules',
    schemaDialect: 'https://json-schema.org/draft/2020-12/schema',
    fixtureClock: {
      at,
      instructions:
        'Synthetic inputs only. Before replay, shift quote at, quote expires and cart expires by the same delta from at to current Unix milliseconds. Never refresh real evidence this way.',
    },
    tools: tools.map((tool) => {
      const { errors = [], ...block } = blocks[tool.name]
      return {
        ...tool,
        id: 'basket.' + tool.name,
        version: '1.0.0',
        requiredScopes: [],
        sideEffects: [],
        may_pay: false,
        failureCodes: ['invalid_input', ...errors],
        ...block,
      }
    }),
    hostOnly: [
      'household',
      'auditedHousehold',
      'importIreland',
      'readReceipt',
      'compareReceipt',
      'reviewStock',
      'capture',
      'confirmReceipt',
      'certify',
      'connect',
      'assessCheckout',
      'identityHousehold',
      'staplesProfile',
      'validateStockCandidates',
      'assessStockCandidates',
      'useFirstPrompts',
      'generateShoppingList',
      'assessApprovalChange',
      'provenanceSlip',
      'createTracer',
      'approvalTimeline',
      'run',
      'moduleMenu',
      'policyStaples',
      'proposeLearning',
      'reviewLearning',
    ],
    unavailable: ['place_order', 'pay', 'medical_advice'],
  }
}
