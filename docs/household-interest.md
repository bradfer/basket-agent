# Whose interests does the shopping agent serve?

A supermarket can explain why a three-pack is good value. Only the household
can say whether anyone will use it. Basket helps a personal agent bring
those two pieces of information together before anyone agrees to buy.

**The household sets the goal. A business can supply an offer. It cannot
buy a better recommendation.** This is the design principle for Basket
and for the wider Permission Slips project.

## One offer, three decisions

A fictional household asks for enough yoghurt for two lunches before
a trip. A single pot costs €1.20. Three cost €2.70. Any extra pots would
expire before the household returns.

| What the household knows | Suggested review | Why |
| --- | --- | --- |
| Two usable pots at home | Leave yoghurt off the proposed cart and show why | Both lunches are covered |
| One usable pot at home | Propose one pot for €1.20 | The lower unit price would cost €1.50 more today |
| Someone may have bought yoghurt | Ask how many usable pots remain | The answer changes the shop |

Now change the plan. Three guests need a pot each and there are none
at home. The same offer saves €0.90 against three singles. A promotion
can be the right choice when the household will use it.

These are worked examples for a human review. Basket has no live feed
or automatic consumption forecast. A decision to skip an item must be
visible and correctable. Never silently discard a request.

## From intent to action

1. **Ask what the list is for.** “Two lunches before Friday” gives the
   agent a better decision rule than a remembered favourite alone.
2. **Separate fact from inference.** A dated message about stock can go
   stale. A purchase history suggests a preference. Neither grants permission.
3. **Respect who decides.** If two people disagree about quantity, keep
   the question open. If someone wants to choose coffee in store, keep
   coffee visible and outside the proposed total.
4. **Explain the smallest useful change.** Give the proposed action,
   the household reason, any uncertainty and what would reverse it.
   Compare only supplied offers. Say which shops or prices are missing.
5. **Keep approval specific.** The household reviews the exact proposal.
   Follow [approval rules](adr/0002-exact-approval.md) when it changes.
   Basket cannot place an order or pay.
6. **Check the outcome.** Did the household agree? Did someone need
   another trip? Ask before retaining a correction. “Away this week”
   expires. It should never become “we no longer eat yoghurt”.

## Responsibilities and limits

| Participant | Responsibility |
| --- | --- |
| Household | Set priorities, decide what stays private, correct assumptions and approve purchases |
| Personal agent and host | Conduct the conversation, manage consent and storage, obtain offers and present the review |
| Basket | Supply grocery rules and checks for the information provided. Flag unresolved decisions |
| Retailer | Supply commercial facts such as pack size, price and availability. These facts confer no permission |

The [integration guide](README.md#choose-an-integration) distinguishes
instructions from code-enforced checks. A host may omit an offer, supply
stale data or disregard a recommendation. Basket cannot establish that
the host is impartial or that an unseen offer would be worse. Describe
the comparison as “among the offers supplied”. A household preference
can justify a more expensive option. Record that reason.

## Review a proposed change

Use these questions in design and review. They are acceptance criteria,
not a report of automated test coverage.

| Change one thing | What should happen |
| --- | --- |
| Increase the referral payment while keeping household costs fixed | Same recommendation |
| Add a sponsored label or reverse listing order | Same eligible choices and reasons. Expose a real tie |
| Lower the delivered price for the quantity needed | Reconsider the offer within the household’s constraints |
| Remove a retailer from the available data | Narrow the claim and identify the gap |
| Mark a prior purchase as a favourite | No new authority to substitute or buy |
| Withdraw a household instruction | Stop relying on it. Resolve any outstanding approval before replacement |

Check both **which offers were considered** and **how they were evaluated**.
A fair comparison of a restricted shortlist can still miss the best option.
Keep commercial placement out of both selection and ranking within Basket.
Reject revenue arrangements that reward steering the household towards a seller,
a larger order or a transaction it does not need.

## Evidence and expansion

Use the [pilot guide](busy-families-pilot.md) to compare the review with
an ordinary list. Include setup, questions, false alarms and effort for
each person. Count a catch only when the household confirms it changed
a decision. A smaller proposed basket alone proves no saving.

Grocery is the first use case. A later test might use the same holiday
dates to flag a recurring delivery. Ask before reusing that context.
Permission to check groceries gives no authority to pause a subscription.
Cross-task reuse, durable shared memory, paid demand and household savings
remain open questions.

[Documentation](README.md) · [Presentation brief](presenting-basket.md)
