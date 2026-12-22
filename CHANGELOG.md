# Change record

## 0.2.0 candidate · 22 December 2026

### DIST-01 · Reproducible distribution checks

The 0.1.0 baseline passed 29 tests. Add ten fixed discovery searches, unavailable-result handling, package/manifest consistency and a single regression and installed MCP test command. No runtime tool change. Verify with `sh checks/verify.sh` on Node 22 and 24. Revert this commit to restore the previous workflow. Retain the search sets for comparable evaluations.

### IE-01 · Irish retailer snapshot import

Add the 0.2.0 host entry point and a synthetic three-store, two-agent end-to-end scenario. No retailer access or new MCP privilege. Store-specific IDs require trusted mappings. Reject invalid context, stale evidence and ambiguous matches. Calculated unit prices are for display. Corrected a test expectation after checking the fixture (€1.40 / 0.8 kg = €1.75/kg). Local verification passed 52 tests plus both installed-package checks. Roll back the package and manifest together to 0.1.0 if host integrations cannot import the new module.
