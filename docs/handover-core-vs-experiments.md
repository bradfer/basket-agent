# Basket experiment register

[Documentation](README.md) · [Package architecture](https://github.com/bradfer/basket-agent/blob/main/ARCHITECTURE.md) · [Implemented modules](modules.md)

This register covers work outside the installed product. The packaged
module guide owns the current behaviour. Use the [pilot guide](busy-families-pilot.md)
for the household protocol. Freeze new simulations unless a pilot
failure or safety finding justifies one.

## Conditions for adoption

Every experiment must meet all five conditions before adoption.

1. Real-household or independent-host evidence for its stated outcome
   (not synthetic alone), with who carried the work counted.
2. Moved behind core entry point with types, error codes, tests in
   test/, docs in docs/ + generated reference, capability card updated.
3. Consent/privacy/security review for any persistence or personal data.
4. Owner (Bradley) explicit promote decision; review date honoured —
   promote, extend once with reason, or archive. No accumulation.
5. No new payment/live-retailer claim sneaks in with promotion.

### E1 First run + holds — [first-run](https://github.com/bradfer/basket-agent/blob/main/experiments/first-run/README.md) (main, PR #37/#38)
Question: can a family get value in 60 seconds and protect choices
they want to make themselves ("leave coffee to me Saturday")?
Expected outcome: completion without login, consent before save,
held item out of order/total but visible uncovered, handled stays
out until explicit add-back, stale approval rejected.
Evidence so far: simulation tests only.
Graduate when: pilot families complete first run unaided in a real
host, protected choices honoured, missed staples not increased,
human seconds/turns acceptable; then fold flow into skill onboarding
+ core hold state. Review 31 Jan 2027.

### E2 Household memory — [memory](https://github.com/bradfer/basket-agent/blob/main/experiments/memory/README.md) (MEM-01) + [memory-next](https://github.com/bradfer/basket-agent/blob/main/experiments/memory-next/README.md) (MEM-02–09)
Question: does remembering profile/stock reduce carrying, or just
move labour to feeding the memory?
Expected outcome: profile-only default; opportunistic grouped stock
from notes/photos that already exist; never deliberate per-item entry.
Ledger counts catches vs interruptions/capture/correction by person,
no composite score, turns engineering-only.
Evidence: synthetic 100 households/8 weeks; grouped review same
outcomes fewer turns; per-item capture loses. MEM-05 two-host
transfer BLOCKED — not evidence.
Graduate when: design-partner pilot with real consenting households,
ledger reviewed with owners, no transfer flag unresolved, identity/
encryption/recovery/deletion reviewed, two independent hosts prove
transfer with zero inherited authority. History prompts stay off
unless grouped budgeted test beats uniform incl capture cost.
Retain memory/ as the reproducible MEM-01 baseline. Direct further
analysis to memory-next only. Review 31 Jan 2027.

### E3 Unsuccessful outcomes — [failures](https://github.com/bradfer/basket-agent/blob/main/experiments/failures/README.md) (merged)

Question: when shop goes wrong (unavailable, substitution, damage,
discount missing, refund), does family find out early in one grouped
exception and get it put right without carrying correction labour?
Expected outcome: approved vs shop-says vs arrived compared;
unknown stays unknown; diet substitution always asks; refund =
evidence pack + draft for exact approval, no promise.
Graduate when: pilot shops show exceptions
caught, minutes-to-resolve and money recovered beat effort, retailer
contact only with exact-words approval. Until then: no live retailer,
refund or returns claim.

### E4 Discovery/holds spec DISC-01–06 (Notion spec; DISC-02 in E1)
Question: can Basket protect discovery/enjoyment, not just replenish?
Expected: modes Replenish/Optimise/Explore/Leave-to-me; one optional
idea only with permitted data. DISC-03–05 NOT built.
Graduate when: holds proven in pilot first; discovery only with
permitted retailer data, verified price/stock, exclusions honoured,
regret/enjoyment measured. Allowance/budget design stays parked.

### E5 Validation/portability — PR #22 test/validation-portability (historical branch)
Question: can strangers find/install Basket and transfer household
history across clients?
Expected: reproducible search coverage, clean installs, cross-client
transfer on fictional evidence.
Review outcome: keep #22 open for checks/portable.py (Python MCP
client) and checks/transfer.mjs (paired Node installations). Current
main already has discovery checks. Revalidate the isolated checks
against a current package before considering reuse. Historical results
do not establish independent host adoption.

### E6–E10 Other simulations

| Study | Question before adoption |
| --- | --- |
| [Busy families](https://github.com/bradfer/basket-agent/blob/main/experiments/busy-families/README.md) | Do replenishment prompts prevent more work than they create? |
| [Platform simulation](https://github.com/bradfer/basket-agent/blob/main/experiments/platform-sim/README.md) | Can we explain a retailer handoff while the retailer owns checkout? Review 28 February 2027. |
| [Collaboration](https://github.com/bradfer/basket-agent/blob/main/experiments/collaboration/README.md) | Does a second agent reduce chasing and missed needs? |
| [Judgement ledger](https://github.com/bradfer/basket-agent/blob/main/experiments/judgement-ledger/README.md) | Can a family weigh money against time and effort without an arbitrary score? |
| [Authority](https://github.com/bradfer/basket-agent/blob/main/experiments/authority/README.md) | Does approval concentrate the work on one person? |

## Related research

[Distribution](distribution.md) tracks discovery and activation separately.
[Retailer combinations](grocer-combinations.md) records evidence requirements.
[Wallet research](https://github.com/bradfer/basket-agent/blob/main/research/README.md)
confers no payment authority.
