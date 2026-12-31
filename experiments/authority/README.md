# Authority by stakes (experiment, synthetic only)

Plain example: one parent becomes the named approver for everything.
Every rule change, approval and disagreement routes to them — probably
the person already carrying most of the remembering. The system looks
fair and well logged, but it has made that person's load official, and
when something goes wrong the record says they signed it. A bottleneck,
then a blame address.

This experiment implements the counter-design, simulation/spec only
under the simulation freeze (no product claim, excluded from the
package, graduate only when a pilot failure names the need, review
2027-02-28):

- **Authority by stakes.** Routine/bounded changes inside agreed bounds
  need no named approver. Identity changes, dietary/protected rules,
  budget limits and who-may-propose do. Unknown stakes escalate.
  Protected is never delegable.
- **Delegation with expiry and review**, like a tolerance. Expired or
  revoked delegation approves nothing. If one person approves nearly
  everything, `approverLoad` surfaces a transfer flag, not compliance.
- **Open rule proposals.** Any human — approver or not, agent or not —
  may propose a rule change; enactment is stakes-gated and
  revision-bound. Context-change triggers (new child, guest/carer,
  member leaves, income/dietary change) re-open founding rules so the
  first version cannot freeze the household.
- **Freeze-and-converse claim conflicts.** The contested item freezes,
  the rest of the basket proceeds, both claims keep provenance, and the
  disagreement returns as a conversation — never arbitration by
  confidence, recency or who usually wins. The default while
  disagreeing is declared per instance in advance (`not-buy` usually;
  `buy-deadline` when a birthday makes not-buying the costly option).
  Unresolved conflicts expire visibly; timeout never resolves them.
- **Effort measurement with consent.** Per-person consent, purpose
  limited to rebalancing work, asymmetric visibility (own detail;
  household sees transfer flags, never league tables or a composite),
  expiry deletes data, and do-not-collect is a real option that
  deletes rather than hides. If it cannot be kept from becoming a
  ranking, do not collect it.
- **Revisable authority profiles + escape hatch.** Shared-budget,
  separate-money, elder-led and tacit households are data, revisable at
  high stakes by the people bearing the cost. Untyped messages still
  count; "just handle it" is one-off and creates no standing
  permission. The second human is equal by default — propose rules,
  see the full record, claim and fulfil, with or without an agent —
  not a guest interface.
- **Carrying audit.** Permanently beside stopped-carrying vs
  started-carrying: who is carrying more because the protocol exists?

Run: `node --test experiments/authority/authority.test.mjs`
Demo: `node experiments/authority/demo.mjs`
