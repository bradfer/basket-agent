# Change record

## 0.2.0 candidate · 22 December 2026

### DIST-01 · Reproducible distribution checks

The 0.1.0 baseline passed 29 tests. Add ten fixed discovery searches, unavailable-result handling, package/manifest consistency and a single regression and installed MCP test command. No runtime tool change. Verify with `sh checks/verify.sh` on Node 22 and 24. Revert this commit to restore the previous workflow. Retain the search sets for comparable evaluations.
