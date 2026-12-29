const string = { type: 'string', minLength: 1, maxLength: 180 },
  boolean = { type: 'boolean' }
const integer = { type: 'integer', minimum: 0, maximum: 100000000 },
  qty = { type: 'integer', minimum: 1, maximum: 999 }
const list = (items) => ({ type: 'array', items })
const obj = (properties, optional = []) => ({
  type: 'object',
  properties,
  additionalProperties: false,
  required: Object.keys(properties).filter((k) => !optional.includes(k)),
})
const context = {
  household: string,
  revision: integer,
  currency: { type: 'string', pattern: '^[A-Z]{3}$' },
  method: { enum: ['delivery', 'collection'], type: 'string' },
  destination: string,
  slot: string,
}
const pack = { id: string, pack: string, qty }
const item = obj(
  {
    ...pack,
    category: string,
    requires: list(string),
    alternatives: list(obj({ sku: string, maxUnit: integer })),
  },
  ['alternatives'],
)
const policy = obj(
  {
    ...context,
    limit: integer,
    caps: { type: 'object', additionalProperties: integer },
    items: list(item),
    usual: string,
    switchSaving: integer,
  },
  ['usual', 'switchSaving'],
)
const line = { ...pack, sku: string, unit: integer }
const common = {
  ...context,
  store: string,
  quoteId: string,
  expires: { type: 'integer' },
  fees: integer,
  discount: integer,
}
const quote = obj({
  ...common,
  at: { type: 'integer' },
  checkout: integer,
  minimum: integer,
  basis: { type: 'string', enum: ['goods_before_discount'] },
  discountVerified: boolean,
  lines: list(obj({ ...line, claims: list(string), stock: boolean })),
})
const cart = obj({ ...common, total: integer, lines: list(obj(line)) })
export const schemas = {
  policy,
  quotes: list(quote),
  cart,
  requests: list(obj({ ...pack, actor: string, requestId: string })),
}
