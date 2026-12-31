# Judgement ledger (experiment)

Simulation/spec only, synthetic data, excluded from package, no product claim.
Simulation freeze: graduate only when a pilot failure names the need.

Source: Vamshi's Muse feedback, 31 Dec 2026 (its Muse's view, not Vamshi personally).

Plain example: a deal saves €4 but needs three substitution checks, a worse
delivery slot and waste risk. €4 is a fact; ten tired minutes are a judgement
wearing currency. Honest output: "cheaper in money, dearer in attention, your call".

Implemented here:
1. True-cost ledger — components separate, no single number; attention priced
   only by its payer with provenance; sensitivity flip rate shown.
2. Freshness by fact type — stock decays in days, preferences ask, dietary and
   protected constraints never decay silently; proof slip shows asking-vs-assuming friction.
3. Discovery omission check — flags stopped-buying items and habits; occasional
   audit question: what did discovery bring that you wished it hadn't?
4. Platform independence — Basket's own approved/quoted/arrived record (never
   trusts platform receipt); platform policy change requires re-approval like a
   changed store; portable household memory; can say no / route elsewhere /
   say plainly no alternative exists.
5. Pilot gate questions and archive criteria, written before the pilot starts
   (see `PILOT_GATE_QUESTIONS`, `PILOT_ARCHIVE_CRITERIA`).

Incentive note recorded early: if revenue ever depends on orders completing,
judgement about whether to order is compromised. Not a decision now.

Run: `node --test experiments/judgement-ledger/*.test.mjs` · Demo: `node experiments/judgement-ledger/demo.mjs`
Review: 28 Feb 2027 or first pilot failure naming a need, whichever first.
