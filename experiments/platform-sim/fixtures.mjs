// Fictional protocol-shaped fixtures. Shapes are illustrative simulations of
// ACP/UCP/AP2-style objects, not conformance claims and not live data.
export const householdIntent = {
  items: [
    { key: 'milk', label: 'Milk 2L', qty: 1, size: '2L', maxUnitCents: 250, acceptableSubstitutes: ['milk-own-brand'] },
    { key: 'milk', label: 'Milk 2L', qty: 1, size: '2L', maxUnitCents: 250 },
    { key: 'oat-bar', label: 'Oat bars (usual)', qty: 1, dietLinked: true },
    { key: 'olive-oil', label: 'Olive oil', qty: 1, held: true },
  ],
  holds: [{ key: 'olive-oil', label: 'Olive oil', reason: "I'll pick some up Saturday" }],
  budgetCents: 6000,
  totalToleranceCents: 0,
  retailers: ['fictional-grocer'],
  slotWindow: { from: '2027-01-09T09:00', to: '2027-01-09T13:00' },
}

export const acpShapedQuote = {
  shape: 'acp-checkout-session-simulation',
  simulation: true,
  retailer: 'fictional-grocer',
  slot: '2027-01-09T10:00',
  approvedTotalCents: 1250,
  totalCents: 1499,
  lines: [
    { key: 'milk', label: 'Milk 2L', qty: 2, unitCents: 240 },
    { key: 'oat-bar', label: 'Oat bars (different recipe)', qty: 1, unitCents: 300, substitutedFor: 'oat-bar' },
    { key: 'olive-oil', label: 'Olive oil', qty: 1, unitCents: 699 },
  ],
}

export const ucpShapedOrder = {
  shape: 'ucp-order-simulation',
  simulation: true,
  status: 'delivered',
  chargedCents: 1499,
  discountExpectedCents: 100,
  discountAppliedCents: 0,
  lines: [
    { key: 'milk', label: 'Milk 2L', qty: 2 },
    { key: 'oat-bar', label: 'Oat bars (different recipe)', qty: 1, substitutedFor: 'oat-bar' },
  ],
}

export const approvedRecord = {
  totalCents: 1250,
  lines: [
    { key: 'milk', label: 'Milk 2L', qty: 2 },
    { key: 'oat-bar', label: 'Oat bars (usual)', qty: 1, dietLinked: true },
    { key: 'olive-oil', label: 'Olive oil', qty: 1, held: true },
  ],
}
