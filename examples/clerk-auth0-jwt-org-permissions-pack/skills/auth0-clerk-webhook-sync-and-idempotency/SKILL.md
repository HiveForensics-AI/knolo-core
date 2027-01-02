---
name: auth0-clerk-webhook-sync-and-idempotency
description: Keep local app databases synchronized with Clerk/Auth0 user and org events using Svix/HMAC verification, out-of-order upserts, and reconciliation jobs.
---
# Idempotent Identity Sync

## Data Sync Hygiene
- Verify every Clerk (`svix-signature`) or Auth0 Log Stream / Action webhook signature on the raw request body before parsing JSON.
- Handle `user.created`, `user.updated`, `user.deleted`, and `organizationMembership.*` webhooks with idempotent `UPSERT` (`ON CONFLICT (external_id) DO UPDATE`) and event-timestamp guards so out-of-order retries never overwrite newer profiles.
- Never rely on webhooks alone for first-login provisioning: include a lazy just-in-time upsert fallback if a freshly signed-up user hits your API milliseconds before the webhook arrives.
