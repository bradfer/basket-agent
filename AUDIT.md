# Audit and release protocol

## Engineering evidence

Use a feature branch and PR. Record the change, failure modes, tests and rollback in CHANGELOG.md. Run `sh checks/verify.sh` on each iteration. Review the diff and require passing Node 22 and 24 results before merging. GitHub Actions associates logs with each commit. Verify the pinned anonymous download on main. These are documented practices. Repository-level branch protection is separate.

The test command runs the regression suite, two-agent example, offline npm packing, isolated installation, MCP conversation and the host-side simulated household journey. Keep synthetic data in CI. For rollback use the previous reviewed commit in a new revert PR and restore its install pin. Never rewrite published history.

## Private pilot

Use `openPilot(directory, policy, roles)` from [the example](examples/private-journal.mjs) with an existing private directory outside source control. The host authenticates each participant and supplies an opaque role map. Dispatch and consume through the returned room and close the handle in a finally block. Start a new run for changed grants. The caller must enforce revocation, define access and retention, and isolate test runs from real ones.

Each action includes an opaque run ID, sequence, host time, participant alias, role, operation, before/after revision, outcome, bounded reason and may_pay=false. A matched event means a one-time comparison only. A retry reports a past decision and cannot restore an approval. No raw actor IDs, retry keys, item details or credentials are journalled. Keep the identity mapping private at the host.

The example writes one file per run with exclusive creation, owner-only POSIX permissions and synchronous flush. The library requires append(event) to return true synchronously. On missing acknowledgement it quarantines the in-memory session. Stop, reconcile the last durable entry with the host and re-establish fresh owner approval. The journal cannot reconstruct a basket and is neither tamper-proof nor an atomic store. Use a transactional state and event store for production.

The importer separately returns per-store inclusion and rejection reasons. Store these against the run and revision in the host. Reject invalid batches, logging only allowlisted error codes. Standalone MCP calls have no household principal or automatic telemetry. This module does not change hosted service logging.

## Receipt comparisons

Run the local comparison under a private host run ID. Retain the release commit, consent basis, capture timestamp, mapping revision, inclusion or exclusion codes and signed differences in the restricted pilot record. Record missing estimates as null. Do not push private evidence or household totals to GitHub. The offline CLI emits a report to the caller and does not store it. Its audit output is separate from the household action journal. CLI failures produce bounded reason codes. See the [receipt guide](skills/family-shopping/references/receipts.md).
