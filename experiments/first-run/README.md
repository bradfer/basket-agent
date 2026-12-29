> Tier: Experiment (see ARCHITECTURE.md). Review by 31 Jan 2027: promote with tests or archive. Synthetic only, may_pay=false.

# Basket 60-second first run + DISC-02 holds · 29 Dec 2026

Simulation/experiment only, outside distributed package. Synthetic fictional
catalogue, no login, no live prices/checkout/payment, `may_pay=false`.

Flow: paste/photo/voice staples -> consent-before-save profile (nothing saved
until explicit yes) -> fictional shop slip with exact total, per-line
provenance, fingerprint; any total change reapproves.

Hold folded in: "leave coffee to me Saturday" excludes coffee from lines and
total, shows it uncovered ("You're picking up coffee on Saturday. Outside
this total."), expiry marks unresolved, silence never authorises a line.
Explicit actions only: handled / help me choose / add the usual for review.
In-store purchase invalidates stale slip and removes duplicate.

Demo: `node experiments/first-run/demo.mjs`
Tests: `node --test experiments/first-run/first-run.test.mjs` (T01-T04, T11 + flow)
Measure in pilot: completion, human seconds, turns, catches, protected
choices honoured, missed staples. No composite score.
