# Clerk & Auth0 Multi-Tenant Organizations, JWKS Caching & Webhook Sync Knowledge Pack

Managed authentication architecture for Clerk/Auth0 local JWKS verification, organization RBAC claims, webhook DB synchronization, and session revocation.

## Included Skills
- `auth0-clerk-local-jwks-and-claim-validation` - Local JWKS Signature Verification, Strict aud/iss/azp Checks & Banning decode()
- `auth0-clerk-org-rbac-and-tenant-scoping` - Organization-Scoped JWT Claims, Backend Permission Re-Checks & Short Token TTLs
- `auth0-clerk-webhook-sync-and-idempotency` - Signed Webhook User/Org Sync, Upsert Idempotency & Reconciliation Backfills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 14d46e355373b6cb703b230287b3899f09bbdab6416188302951a8ec24e714b5`)
- Verified `stateRoot`: `sha256-4d90b12df80a955739bda1be0d9dc0b7bc3024a52fd6201581dcbb68cfc72589`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/clerk-auth0-jwt-org-permissions-pack/build.mjs
node examples/clerk-auth0-jwt-org-permissions-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
