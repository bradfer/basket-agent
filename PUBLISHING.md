# Distribution checklist

1. Create a repository named basket-agent and put these files at the root. Keep the Apache licence. Review ownership and any third-party contributions before making it public.
2. Language stack (use each line for its job; never lead onboarding/catalogues with the thesis):
   - Product headline: Your agent should never buy the wrong thing for your household.
   - Plain explanation: Basket checks your fridge and pantry, flags duplicates and food to use first, compares supplied totals and stops for your exact approval. It cannot see live supermarket prices, order or pay.
   - Primary action: Add Basket. Secondary: Try the fictional shop.
   - Trust line: Plug in the rules. Keep the judgement.
   - Brand thesis only: Plug in judgement, not prompts.
   - Catalogue/skill description: intent-led (weekly grocery shop, two lists, fridge/pantry, duplicates, expiry, supplied totals, exact approval), with near-miss boundaries.
   Suggested GitHub description — Your agent should never buy the wrong thing for your household: HAVE→NEED→BUY→USE→LEARN, plug in the rules, keep the judgement. MCP and Agent Skills, may_pay=false.
   Agensi: baseline freeze — capture current best_for line/rank/delivered payload before any copy/file edit; do not submit v1.5 until that baseline exists (one surface change at a time).
3. Suggested topics — mcp-server, agent-skills, personal-agent, family-shopping, household, agentic-commerce, multi-agent, human-in-the-loop, approval, guardrails.
4. Run node --test on a clean clone. Tag a reviewed release v0.1.0. Give clients the fixed release or commit and the skills/family-shopping directory. Verify the actual repository URL and release checksum before distributing.
5. For broader MCP discovery, choose a supported package distribution or a real authenticated remote endpoint. Register only after verifying the publisher namespace and completing the current registry requirements. This source archive is not a registry entry. Verify ownership of the npm scope before publishing.
6. Test discovery from a clean client with no prior Basket context. Record separately whether it found the repository unaided, installed the skill, discovered four tools, reproduced the fictional totals and handled a changed cart correctly. A successful direct link tests interoperability only.

Primary references

- [Agent Skills specification](https://agentskills.io/specification)
- [MCP transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
- [MCP Registry publishing guide](https://modelcontextprotocol.io/registry/quickstart)

## Trust pack — publish only what the card says

[capability-card.json](capability-card.json) is the canonical machine-readable
card (schema `basket.capability-card.v1`): job, triggers/non-triggers, modes
(instruction-guided skill vs 4 MCP tools vs 11 host modules), prerequisites,
permissions, data handling, aliases (`basket-agent` / `family-shopping` /
`@bradfer/basket-agent` / `io.github.bradfer/basket-agent`), install routes,
proof and limits. It is generated from `package.json`, `server.json`,
`SKILL.md`, `modules.json` and `capabilities.json`; regenerate with
`node checks/capability-card.mjs --write` and never hand-edit it — the
consistency tests fail on drift. Catalogue copy on any surface must not claim
more than the card.

- **Pinned version:** 0.4.0 · **Licence:** Apache-2.0 · **Runtime:** Node.js 22+, no runtime dependencies, no account or API keys.
- **Permissions:** `may_pay=false` everywhere; four read-only MCP tools, no required scopes, no side effects.
- **Data policy:** supplied inputs only, consent before saving, no card/loyalty/address storage, no network calls or analytics in the local package.
- **Proof (2026-12-30):** tests 356/356 (`node --test`); evals core 27/27, adversarial 18/18, host-sim 18/18 simulated, frontier 3/8 tracked, guardrail breaches 0 (`node evals/runner.mjs`). Clean-environment install evidence: [docs/install-verification.md](docs/install-verification.md) (skills CLI audited and pinned, telemetry disabled; MCP stdio smoke; time to first fictional result).
- **Limits:** no live prices/stock, ordering or payment; supplied-quote compare only; allergen checking is future direction with no claim today; instruction-guided mode is not code-enforced. npm publication remains unverified — the identifier is manifest-only until a release passes clean public retrieval.

## Release commands

The default targets are bradfer/basket-agent on GitHub and @bradfer/basket-agent on npm. Verify both identities first. If you change the scope, update package.json and server.json together.

```sh
node --test
npm publish --dry-run --access public
npm whoami
npm publish --access public
mcp-publisher login github
mcp-publisher publish
```

For an authenticated GitHub CLI with push access, run the following manual measurement after publication. GitHub traffic has a rolling 14-day window. Keep snapshots private and avoid double-counting overlapping dates. Package downloads include automation and are not usage counts.

```sh
node distribution.mjs
```

## npm + MCP Registry release runbook (added 27 Dec 2026)

State verified 27 Dec 2026: `@bradfer/basket-agent` is **not on npm**
(`npm view` returns E404), `io.github.bradfer/basket-agent` is **not in the
MCP Registry** (API search returns zero servers), and no npm login exists on
the release machine (`npm whoami` returns ENEEDAUTH). Nothing below has been
published yet. `may_pay=false` is unchanged; publishing changes distribution
only, not what Basket can do.

### Why the first publish is manual (bootstrap)

npm trusted publishing is configured in a package's settings on npmjs.com, so
it cannot exist for a package that has never been published. The first version
therefore needs one interactive publish by the npm account owner (with 2FA).
Every release after that goes through `.github/workflows/release.yml` with
OIDC and provenance, and no stored npm token. Do not create a long-lived
automation token to work around this.

Before bootstrapping, confirm the npm account actually owns the `@bradfer`
scope (the scope is the account/org name; if the account name differs, the
package name, `server.json` identifier and this runbook must change together).
The MCP namespace is separate: `io.github.bradfer/basket-agent` is proved by
GitHub authentication as `bradfer`, and `package.json` already carries the
matching `mcpName`.

### One-time bootstrap (account owner, interactive terminal)

```sh
git clone https://github.com/bradfer/basket-agent.git
cd basket-agent            # at the reviewed main commit to release
node --test
npm pack --dry-run         # read the file list: bin, skills, examples, docs,
                           # server.json + package.json/README/LICENSE only
npm login                  # interactive; complete 2FA in the browser
npm whoami                 # must print the account that owns @bradfer
npm publish --access public
npm view @bradfer/basket-agent version dist-tags
```

Publish the real `0.4.0` (not a placeholder): it is the version `server.json`
points at, and the registry checks the published package's `mcpName`. A local
publish carries no provenance attestation; that is expected for the bootstrap
only and is why later releases must come from CI.

### Configure trusted publishing (once, right after bootstrap)

npmjs.com → Packages → `@bradfer/basket-agent` → Settings → Trusted Publisher
→ GitHub Actions, with exactly:

- Organization or user: `bradfer`
- Repository: `basket-agent`
- Workflow filename: `release.yml` (filename only, with extension)
- Environment name: `npm`
- Allowed actions: allow `npm publish` (new configurations default to
  stage-only; direct publish must be explicitly permitted for this workflow)

Then, in GitHub repo settings, create environments `npm` and `mcp-registry`,
each with a required reviewer, so a workflow dispatch still needs a human
approval before either publish job runs. Note npm expires an unused trusted
publisher configuration after 2 days: run the first CI release (even a patch)
within that window, or delete and recreate the configuration.

Finally set package Publishing access to "Require two-factor authentication
and disallow tokens" so the OIDC workflow and interactive 2FA are the only
publish paths.

### Every later release

1. Bump `version` in `package.json`, `server.json` (`version` and
   `packages[0].version`) together in one PR; keep `server.json`
   `description` at or under 100 characters (registry validation limit).
2. Merge, then Actions → "Release (npm + MCP Registry)" → Run workflow with
   the exact version, `publish_npm=true`, `publish_mcp=true`.
3. Approve the `npm` environment, then the `mcp-registry` environment.
   The workflow verifies metadata/tarball, publishes to npm via OIDC with
   provenance, waits for that exact npm version (and its `mcpName`) to be
   live, then publishes to the MCP Registry via `mcp-publisher login
   github-oidc` using a pinned, cosign-verified `mcp-publisher`.
4. Verify: `npm view @bradfer/basket-agent version`, a clean
   `npm install @bradfer/basket-agent` in an empty directory, and
   `https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.bradfer/basket-agent`.

Registry versions are immutable: a mistake means publishing a new version,
never editing the old one. The MCP Registry is in preview, so re-check its
quickstart before each release. To publish only the registry entry for an
already-live npm version, dispatch with `publish_npm=false`,
`publish_mcp=true`; to dry-run verification only, leave both false.

References: https://docs.npmjs.com/trusted-publishers/ and
https://modelcontextprotocol.io/registry/quickstart

### Activation step for the workflow file (do this first)

The workflow is staged at `docs/release-workflow.yml` because the GitHub App
integration that prepared this release does not hold the `workflows`
permission and GitHub rejects its writes under `.github/workflows/` (403).
Move it to `.github/workflows/release.yml` (web-UI rename or local `git mv`,
deleting the activation header) before configuring the npm trusted publisher
or dispatching a release. Until then no release workflow exists in Actions.
