# Meilisearch Multi-Tenant Search Tokens & API Key Isolation

## Operational Rules
- Never expose the master key or admin API keys to browsers or mobile clients; mint short-lived signed tenant tokens with embedded `filter` predicates (for example `tenant_id = 42`) derived from a scoped search key.
- Always set an explicit `expiresAt` claim on tenant tokens and rotate parent search keys on a scheduled cadence without touching the master key.
- Validate that every tenant-scoped filter field is declared in `filterableAttributes` before deploying tenant tokens, or search requests will fail with invalid filter errors.
- Restrict the Meilisearch HTTP listener behind a TLS-terminating reverse proxy with per-IP rate limiting on search endpoints.

## Verification Checklist
- Verify an expired or tampered tenant token is rejected with HTTP 403.
- Confirm cross-tenant queries cannot return documents belonging to another `tenant_id`.\n