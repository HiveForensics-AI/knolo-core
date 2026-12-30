---
name: event-store-projections-and-backup
description: Monitor ZITADEL PostgreSQL/CockroachDB event-store projection lag and verify WebAuthn origin consistency.
---
# Event-Store Projection Health & Passkey Origin Hygiene

## Operational Guidance
- Keep `ExternalDomain` and `ExternalSecure: true` immutable once passkeys/WebAuthn credentials are enrolled, because changing the RP ID invalidates existing user passkeys across the instance.
- Alert on `zitadel_projection_current_sequence` lag and `ready` probe status on PostgreSQL/CockroachDB backing stores, and test database PITR restores together with the ZITADEL masterkey (`--masterkeyFile`) in staging.
