# Basket documentation

Basket helps a personal agent check a proposed shop against the household’s
needs. Start with the list you already have. A useful review can end with
no purchase. The household handles checkout. Basket cannot order, pay,
verify live stock or guarantee allergen safety.

## Start with a task

| I want to… | Start here | What to expect |
| --- | --- | --- |
| Understand the product | [Whose interests does the shopping agent serve?](household-interest.md) | Intent, commercial independence and limits |
| Present Basket | [Competition and demo brief](presenting-basket.md) | Short pitch, walkthrough and evidence boundaries |
| Check a list | [Example week](example-week.md) · [Prompts](prompt-pack.md) | A fictional shop and questions you can reuse |
| Run the first household trial | [Pilot guide](busy-families-pilot.md) | A supervised review, with external recruitment paused |
| Add Basket to an agent | [Installation](../README.md#add-basket) · [Quick start](../README.md#quick-start) | An installation pin and a fictional test |
| Build a host | [Module guide](modules.md) · [Integration contract](../skills/family-shopping/references/contract.md) | Inputs, decisions, host responsibilities and limits |
| Change the project | [Architecture](https://github.com/bradfer/basket-agent/blob/main/ARCHITECTURE.md) · [Contributor guide](https://github.com/bradfer/basket-agent/blob/main/CONTRIBUTING.md) | Code boundaries, source files and verification |

### Try one decision

> Milk is on both lists. We may have an unopened carton. Leave coffee for me to choose on Saturday.

Keep milk as one unresolved need. Ask whether there is enough at home
before reducing the quantity. Keep coffee visible but outside the proposed
cart. During the trial the person running the review tracks this choice.
The [holds decision](adr/0005-holds.md) describes the intended behaviour.

## Choose an integration

- **Instructions.** The [skill](../skills/family-shopping/SKILL.md) and
  [onboarding guide](../skills/family-shopping/references/onboarding.md)
  tell an assistant how to conduct a review. Compliance depends on the host.
- **Read-only tools.** The [MCP guide](grocery-shopping-mcp-server.md)
  explains the tool surface. Check the [capability card](../capability-card.json)
  for available operations, permissions and prerequisites.
- **Host application.** Use [household policy](household-policy.md),
  [identity](../skills/family-shopping/references/identity.md) and the
  [error contract](errors.md). A host owns authentication, private storage
  and the confirmation interface.

**Replacing a cart?** Follow [exact approval](adr/0002-exact-approval.md).
An approved snapshot is single use. To replace it directly, withdraw the
old approval, obtain fresh quotes and ask the owner again. See
[tolerances](approval-tolerances.md) for permitted changes to a review.
Check the installed revision before relying on behaviour from main.

## Household questions

| Question | Guide | Implementation detail |
| --- | --- | --- |
| How does the weekly shop work? | [Shopping assistant](ai-grocery-shopping-assistant.md) | [Agent skill](grocery-shopping-agent-skill.md) |
| What if both people add milk? | [Shared lists](shared-family-shopping-list.md) | [Stock review](../skills/family-shopping/references/stock.md) |
| Can the agent remember what we have? | [Pantry](pantry-inventory.md) · [Memory](household-memory.md) | [Memory experiment](adr/0004-local-first-memory.md) |
| What can I delegate? | [Guardrails](shopping-agent-guardrails.md) | [Approval decisions](adr/README.md) |
| Can I compare Irish shops? | [Ireland](ireland-grocery-shopping.md) | [Snapshot format](../skills/family-shopping/references/ireland.md) · [Retailer coverage](grocer-combinations.md) |
| Did I get what I approved? | [Receipts](../skills/family-shopping/references/receipts.md) | [Evidence checks](../skills/family-shopping/references/evidence.md) |

## Evidence and decisions

- **Current automated results.** [Generated proof](https://github.com/bradfer/basket-agent/blob/main/checks/proof.json)
  records test and evaluation counts. [Evaluation methods](evals-observability.md)
  explain what was measured. Simulated runs cannot establish household benefit.
- **Work outside the package.** The [experiment register](handover-core-vs-experiments.md)
  records the questions, evidence and conditions for adoption. The
  [decision index](adr/README.md) records why a rule was chosen.
- **Finding and installing Basket.** [Distribution](distribution.md),
  [discovery audit](discovery-audit.md), [discovery trials](https://github.com/bradfer/basket-agent/blob/main/EVALUATION.md), [agent trials](agent-trials.md)
  and [installation evidence](install-verification.md) cover separate steps.
  A successful install tells us nothing about repeat use.
- **Historical evidence.** [Evaluation history](https://github.com/bradfer/basket-agent/blob/main/evals/HISTORY.md), [debug diary](debug-diary.md),
  [stock test gaps](stock-test-gaps.md) and [December handoff](release-handoff.md)
  describe specific revisions. Use the [change record](https://github.com/bradfer/basket-agent/blob/main/CHANGELOG.md)
  to see what changed since then.

## Where to make a change

| Information | Edit here |
| --- | --- |
| Product principles and public claims | Update the household principle first, then its examples in the presentation brief and README. |
| Household workflow or host instructions | The relevant guide above. For the five shared guides edit the source in docs, then run `npm run docs:sync`. The [generator](https://github.com/bradfer/basket-agent/blob/main/checks/sync-docs.mjs) lists them. Other skill references are maintained in place. |
| Runtime behaviour | Code and tests first. Explain the decision in the relevant ADR and update the affected guide. |
| Installation and release | The [README](../README.md) owns the pin. [Publishing](https://github.com/bradfer/basket-agent/blob/main/PUBLISHING.md) owns the release steps. [Audit](https://github.com/bradfer/basket-agent/blob/main/AUDIT.md) owns verification and rollback. |
| Proof and capability card | Run `npm run proof` from the repository. Review the generated changes together. |
| Private pilot observations | Keep them in the household’s private log. Use fictional examples in this repository. |

Link new guides here and run `npm run docs:check`. Report sensitive issues
through the [security process](https://github.com/bradfer/basket-agent/blob/main/SECURITY.md).
