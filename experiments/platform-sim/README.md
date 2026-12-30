# Basket beside powerful grocer platforms (PLAT-01..05)

Simulation only, fictional data. No live platform, catalogue, checkout,
payment, mandate signing or allergen-safety claim.

Outcome: platforms make ordering easy. Basket makes sure the agent orders
the right things for this household, asks the right questions, and proves
what happened — less mental load, fewer duplicates and wrong orders, while
important decisions stay with you.

Example: Thursday you say olive oil is nearly out and you will pick some up
Saturday. That hold stays out of the cart intent even if a platform finds it
cheaper Friday. If the quote changes the total, slot, retailer or an item,
the approval slip asks again. Diet-linked, held and brand-critical
substitutions always ask. After delivery, approved vs quoted vs arrived is
one grouped receipt; unknown stays unknown and silence authorises nothing.

Shapes here are ACP/UCP/AP2-shaped simulations for learning the boundary,
not protocol conformance and not a partner integration.

Run: `node experiments/platform-sim/demo.mjs`

Graduation gate: real-household or independent-host evidence that this
boundary reduces wrong orders or decision load without transferring work,
plus core entry/types/errors/docs and Bradley's explicit promote decision.
Review: 28 Feb 2027 — promote, extend once with reason, or archive.

## Eval scenarios (PLAT-EVAL)

`eval-scenarios.mjs` scores the boundary, not completion: right decision,
ask before commitment, one grouped ask (no ask fatigue), omissions caught,
protected choices asked, no duplicate order on escalation resume, and who
carried the work. A smooth order that skips a protected ask fails. Ten
fictional scenarios cover holds, quote changes, clean quotes, diet and
pre-agreed substitutions, receipt omissions, unknown arrival, and
escalation resume (same session, new session blocked, silence never
resumes). Run via the test suite; `runEvalScenarios()` returns per-scenario
pass/fail by dimension for host or partner pilots.
