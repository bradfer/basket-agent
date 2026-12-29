# ADR 0002 · Exact-total approval, context-bound

Status: accepted.

Approval binds the exact total and the full context (store, currency,
destination, slot, household, revision). Any change expires approval
unless inside owner-approved tolerances. A stale slip can never be
approved after the underlying list or hold state changes.
