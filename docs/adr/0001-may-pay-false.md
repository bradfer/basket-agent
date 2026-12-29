# ADR 0001 · Basket never pays

Status: accepted.

Basket plans and checks; it never orders or pays (`may_pay=false` in
every module and mode). The host/owner does checkout separately.
This is structural, not a setting: there is no payment path to
misconfigure, which is the strongest guardrail the product has.
