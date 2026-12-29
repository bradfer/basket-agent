export function demo(now = Date.now()) {
  const policy = {
    household: 'fixture',
    revision: 1,
    currency: 'EUR',
    destination: 'zone-1',
    method: 'delivery',
    slot: 'Fri 18–20',
    limit: 7000,
    caps: { home: 1200 },
    usual: 'Oak Market',
    switchSaving: 200,
    items: [],
  }
  const rows = [
    ['whole-milk', '2L', 2, 225, 235, 219],
    ['white-bread', '800g', 2, 140, 135, 145],
    ['eggs', '12', 1, 435, 420, 435],
    ['butter', '227g', 1, 199, 215, 205],
    ['cheddar', '400g', 1, 270, 285, 299],
    ['chicken', '500g', 2, 649, 589, 625],
    ['mince-10', '500g', 1, 495, 475, 499],
    ['spaghetti', '500g', 1, 85, 79, 99],
    ['basmati', '1kg', 1, 195, 159, 179],
    ['tomatoes', '6', 1, 139, 129, 140],
    ['bananas', '6', 1, 249, 235, 249],
    ['apples', '6', 1, 225, 225, 215],
    ['tissue', '9 rolls', 1, 400, 420, 459],
    ['laundry', '25 washes', 1, 330, 320, 355],
    ['coffee', '200g', 1, 330, 350, 299],
    ['tea', '80 bags', 1, 150, 179, 159],
  ]
  policy.items = rows.map(([id, pack, qty]) => ({
    id,
    pack,
    qty,
    requires: [],
    category: ['tissue', 'laundry'].includes(id) ? 'home' : 'food',
  }))
  const { household, revision, currency, destination, method, slot } = policy
  const quotes = ['Oak Market', 'River Grocer', 'Orchard'].map((store, i) => ({
    household,
    revision,
    currency,
    destination,
    method,
    slot,
    store,
    quoteId: 'example-' + i,
    at: now,
    expires: now + 900000,
    fees: [350, 300, 450][i],
    minimum: 3000,
    basis: 'goods_before_discount',
    discount: i ? 0 : 500,
    discountVerified: true,
    checkout: [5380, 5709, 6020][i],
    lines: rows.map(([id, pack, qty, ...prices]) => ({
      id,
      sku: id,
      pack,
      qty,
      stock: true,
      claims: [],
      unit: prices[i],
    })),
  }))
  return { policy, quotes }
}
