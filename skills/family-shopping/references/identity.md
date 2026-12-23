# Installed identity pilot · trusted host only

This experimental API changes the pilot configuration. Existing integrations must add client-bound grants and a denial logger. The four public agent tools remain read-only. No tenant, discovery endpoint, payment or merchant connection is included.

## Host responsibilities

- Import `identityHousehold` from `@bradfer/basket-agent/identity` in a trusted server. Keep the returned object private. Never register its methods as tools or forward arbitrary method names. Supply server time only. Never accept a clock, role, policy, price source, signing key or client configuration from a request.
- Configure the exact HTTPS issuer, API audience and reviewed RS256 public keys by key ID. Use a dedicated API audience. This fixture adapter accepts signed JWTs with a lifetime of at most one hour. Pass the verified client identity through the issuer's signed `azp` or `client_id` claim. Both must agree if present. Do not use ID tokens.
- Set `roles` per subject. Resolve `grant(subject, client)` synchronously on every operation from host-controlled state. Return an opaque unique `id`, `clientId`, `household`, `role`, `kind`, `revoked`, `expires` in Unix milliseconds and `scopes`. Give every replacement grant a new ID. Never reactivate a revoked ID. Both token and grant must include the requested basket scope. Agents have contributor roles only. Give owner grants only to verified human sessions on a dedicated owner client.
- Only a trusted owner route can approve. Supply `confirmOwner` as a synchronous check against a separate owner decision. Verify the subject, client, grant, household, revision, action key, complete cart and fresh host-sourced quotes. Require a short-lived, single-use decision, with an idempotent lookup for identical retries. Never trust a caller-provided confirmation field. No callback or any result other than true denies approval.
- The host-only `reviewHandoff` compares one simulated cart after rechecking the approving grant. An attempted comparison consumes the local decision even on a mismatch. Failed authentication prevents comparison. A match conveys no payment authority.
- Configure a private journal with a unique run ID and synchronous append. Separately supply `onDenied` for identity denials. Acknowledge only after recording. Returning anything other than true quarantines access. Denial events contain the operation, time, outcome, reason and payment flag. Keep the host's private correlation ID outside model inputs. Successful reads and operator actions such as rotation require host access logs.
- For key rotation call `rotateKeys` from the control plane with a complete trusted replacement map. Install overlapping pins, verify the new key, then retire the old one. On compromise remove affected keys immediately. The host owns authenticated key distribution and rotation logs.

## Verification and limits

Run `sh checks/verify.sh` from the repository root. The packaged integration check uses temporary keys, a synthetic issuer and in-memory grants. Its confirmation flag is a test double. Never use it in a real owner flow.

Before enabling a real deployment verify the tenant's access-token profile, trusted owner UI and client separation, durable audit and retry handling, rollback, consent withdrawal and rotation with an independent reviewer. This single-process pilot does not persist state or retrieve keys. Discard outstanding approvals on restart. No live provider compatibility is asserted.
