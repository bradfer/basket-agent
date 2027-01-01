# Error-code contract

Basket functions throw `Error` objects whose `message` is a stable,
machine-readable code (snake_case), never prose. Hosts may branch on
these codes; renaming or removing one is a breaking change. Human
wording belongs to the host (see `reason-codes.mjs` for display text).

Codes present in the codebase at the 29 Dec 2026 audit fix:

- `access_denied`
- `approval_active` — revoke the current approval before replacing it.
- `approval_blocked`
- `correction_requires_owner_and_history`
- `corrupt_authority`
- `denied`
- `duplicate_event`
- `expiry_before_observed`
- `future_timestamp`
- `identity_denied`
- `incomplete`
- `input_too_large`
- `interrupted_write`
- `invalid_actor`
- `invalid_alternatives`
- `invalid_caps`
- `invalid_cart`
- `invalid_catalogue`
- `invalid_clock`
- `invalid_confidence`
- `invalid_confirmation`
- `invalid_context`
- `invalid_date`
- `invalid_dir`
- `invalid_endpoint`
- `invalid_evidence`
- `invalid_feeds`
- `invalid_generation`
- `invalid_header`
- `invalid_household`
- `invalid_id`
- `invalid_input`
- `invalid_item`
- `invalid_journal`
- `invalid_learning_evidence`
- `invalid_line`
- `invalid_location`
- `invalid_number`
- `invalid_observation`
- `invalid_observation_qty`
- `invalid_pack`
- `invalid_plan`
- `invalid_policy`
- `invalid_price`
- `invalid_product`
- `invalid_profile`
- `invalid_provenance`
- `invalid_qty_basis`
- `invalid_receipt`
- `invalid_reference`
- `invalid_request`
- `invalid_review`
- `invalid_revision`
- `invalid_size`
- `invalid_source`
- `invalid_sources`
- `invalid_staples`
- `invalid_stock`
- `invalid_stock_candidate`
- `invalid_store`
- `invalid_summary`
- `invalid_tolerance_proposal`
- `invalid_tolerances`
- `invalid_trace_events`
- `invalid_undo`
- `journal_busy`
- `journal_unavailable`
- `malformed_import`
- `malformed_version`
- `may_pay_must_be_false`
- `missing_ack`
- `missing_case`
- `missing_retry_key`
- `oversize_text`
- `owner_only`
- `page_limit`
- `payment_field_rejected`
- `recorded_before_observed`
- `replayed_reply`
- `require_one_output_per_case`
- `review_invalidated_evidence`
- `review_invalidated_household`
- `review_invalidated_revision`
- `review_mismatch`
- `review_required`
- `secret`
- `skip_not_confirmed`
- `stale_revision`
- `staple_conflict`
- `stock_clock`
- `stock_conflict`
- `stock_context`
- `stock_denied`
- `too_large`
- `unauthorised_mutation`
- `unavailable`
- `unknown_arm`
- `unknown_item`
- `unknown_stock_event`
- `unknown_tool`
- `unsupported_action`
- `unsupported_format`
- `wrong_household`

Dynamic codes of the form `invalid_<field>` / `duplicate_<field>` are
also thrown by validators; treat the prefix as the contract and the
suffix as the offending field name.
