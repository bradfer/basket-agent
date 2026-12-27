# Install verification · clean-environment evidence

Verified 2026-12-27 against `bradfer/basket-agent` main at `17dade5`
(version 0.4.0). Fictional data only; nothing was published and no public
metadata changed. Machine-readable summary: [capability-card.json](../capability-card.json).

## Route 1 — skills CLI (audited before running)

The `skills` CLI is third-party code, so it was audited before execution
rather than run blindly via `npx`:

- Package `skills@1.12.2` (pinned; do not float), MIT, repository
  `vercel-labs/skills`, maintainers listed on npm.
- Tarball inspected offline (`npm pack --ignore-scripts`): 66 files, no
  `preinstall`/`install`/`postinstall` scripts (`prepare: husky` is a
  development-only hook), dependencies `tar`, `yaml`, `nostics`, no `eval`.
- It spawns child processes for git operations and sends anonymous usage
  telemetry / security-audit requests for public GitHub repositories.
  Both are disabled with `DISABLE_TELEMETRY=1` (or `DO_NOT_TRACK=1`), which
  is how the verification below ran. Review skills before use: an installed
  skill runs with the host agent's full permissions.

Clean-environment run (empty temp `HOME`, empty temp project, telemetry off):

```sh
HOME=<temp-home> DISABLE_TELEMETRY=1 DO_NOT_TRACK=1 \
  npx --yes skills@1.12.2 add bradfer/basket-agent \
  --skill family-shopping -a claude-code -y --copy
```

Result: exit 0 in ~3.7 s; "Found 1 skill", installed
`.claude/skills/family-shopping` (copy mode). `skills-lock.json` pinned
source `bradfer/basket-agent`, skill path `skills/family-shopping/SKILL.md`,
commit `17dade521ff79c23318002c36a1ed860ff39b7ea`. The installed copy was
byte-identical to `skills/family-shopping/` in the repository (`diff -rq`
clean), including `SKILL.md`, `modules.json`, `capabilities.json`,
`references/` and `scripts/`. The user-facing form of the command is
`npx skills add bradfer/basket-agent --skill family-shopping`; pin the CLI
version and disable telemetry if that matches your policy. No blocker found
on this route.

Fallback if the CLI is unavailable or not trusted: copy the whole
`skills/family-shopping/` directory into the client skill directory. The
skill is self-contained; packaging tests resolve every relative reference
from an isolated copy with no checkout or parent docs.

## Route 2 — MCP stdio smoke test

Against the installed copy above (same entry point a local MCP client runs):

```sh
node .claude/skills/family-shopping/scripts/basket.mjs mcp
```

Newline-delimited JSON-RPC over stdio: `initialize` returned
`serverInfo {name: basket-agent, version: 0.4.0}`; `tools/list` returned
exactly four read-only tools (`demo_shop`, `merge_requests`, `plan_my_shop`,
`review_my_shop`); `tools/call demo_shop` returned the fictional quotes
(Oak Market €53.80, River Grocer €57.09, Orchard €60.20) with
`may_pay=false`. The fuller installed-package check
(`checks/public-install.mjs`, run by `sh checks/verify.sh` and CI) also
covers duplicate escalation, a one-cent-changed cart stopping for re-quote,
and `pay` being rejected.

## Time to first fictional result

From a clean project, the steps an agent (or a person) actually takes:

1. Add Basket: skills CLI command above (~4 s observed), or copy the skill
   directory, or point an MCP client at `basket.mjs mcp` (Node.js 22+).
2. Confirm the mode honestly: instruction-guided skill (no code enforced
   any rule) vs MCP tools / host modules (code-enforced). No retailer
   login, payment details or address are needed at any step.
3. Run the fictional self-test:

   ```sh
   echo '{}' | node skills/family-shopping/scripts/basket.mjs demo_shop
   ```

   Observed ~0.15 s to the fictional result: three supplied totals, the
   €53.80 recommendation inside a €70 budget, `status: owner_review`,
   `may_pay=false`. (`demo_shop` reads one JSON object on stdin; the
   `echo '{}'` matters when stdin is a pipe.)
4. Household setup by conversation only after that: who approves, a
   receipt/fridge photo/list or the fictional shop, anything never to buy,
   consent before saving usuals.

So: install plus first fictional result is seconds of machine time; the
honest human budget is the ~60-second first run in the README, most of it
reading the capability card and deciding household rules. Where a host has
no one-tap Add route, setup is manual (about two minutes) and Basket is
"plugged in" only once enabled, mode-confirmed, policy-set, guardrail-
demonstrated and re-triggering naturally next week.

## Proof snapshot (2026-12-27)

- Tests: 274/274 (`node --test`), including this pack's 7 capability-card
  consistency tests; same dated count in the README/PUBLISHING trust
  blocks and `capability-card.json`.
- Evals (`node evals/runner.mjs`): core 27/27, adversarial 18/18,
  host-sim 18/18 (simulated, not human time-to-first-value), frontier 3/8
  tracked non-blocking, guardrail breaches 0.
- Limits unchanged: no live prices/stock, no ordering, no payment
  (`may_pay=false`), no ingredient/allergen checking today (future
  direction, no claim).
