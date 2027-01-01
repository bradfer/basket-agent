# ADR 0002 · Exact-total approval, context-bound

Status: accepted.

Approval binds the exact total and the full context (store, currency,
destination, slot, household, revision). Any change expires approval
unless inside owner-approved tolerances. A stale slip can never be
approved after the underlying list or hold state changes.

## Replacement and retries · 2 January 2027

Within one household room, approval of a revision 1 cart returns room
revision 2. Consume the original exact cart once. To replace it, show the
change to the owner, obtain explicit withdrawal, revoke at revision 2,
then fetch fresh quotes at revision 3 and obtain a new owner decision.
An active approval blocks direct replacement, including after expiry
until cleared. Requests and resolutions invalidate existing approval.
Use the current room revision after a retry, which returns the original
acknowledgement. Separate processes do not share this state.

An audited room accepts optional synchronous onTrace alongside append.
Only acknowledged decisions emit grant, denial or revocation traces.
Retries remain journal entries. A trace never authorises an action.
