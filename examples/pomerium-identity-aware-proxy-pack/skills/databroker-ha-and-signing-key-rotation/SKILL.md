---
name: databroker-ha-and-signing-key-rotation
description: Run Pomerium Databroker on PostgreSQL for multi-replica HA and rotate shared_secret/signing_key cleanly.
---
# HA Databroker Storage & Zero-Outage Key Rotation

## Operational Guidance
- Back the Pomerium Databroker with PostgreSQL in multi-replica deployments instead of in-memory storage so session state, IdP directory sync, and route config stay consistent across rolling updates.
- Use distinct high-entropy keys for cookie_secret, shared_secret, and signing_key stored in an external secrets manager, and monitor pomerium_databroker_sync_errors for IdP directory drift.
