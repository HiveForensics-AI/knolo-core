---
name: revocation-ids-and-root-key-rotation
description: Track Biscuit revocation identifiers for compromised tokens and support multi-key Ed25519 root rotation.
---
# Revocation-ID Tracking & Multi-Key Ed25519 Root Rotation

## Operational Guidance
- Keep Biscuit token TTLs short and maintain a compact Redis/bloom-filter revocation list of Biscuit revocation_ids checked during Authorizer evaluation for high-privilege or long-lived API keys.
- Tag tokens with root_key_id and configure verifiers with a key-set lookup so rotating the Ed25519 signing root key requires zero downtime while old tokens expire naturally.
