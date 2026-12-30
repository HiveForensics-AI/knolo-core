---
name: encryption-key-and-piece-version-pinning
description: Escrow AP_ENCRYPTION_KEY and AP_JWT_SECRET securely and pin Activepieces piece versions cleanly.
---
# Immutable Encryption Key Escrow & Piece Version Pinning

## Operational Guidance
- Persist AP_ENCRYPTION_KEY (32-hex-char) and AP_JWT_SECRET in an external secrets manager before creating any OAuth/API connections, because losing AP_ENCRYPTION_KEY renders all saved connector credentials undecryptable.
- Pin Activepieces flow piece versions deliberately and test piece upgrades in a staging project before promoting critical billing or CRM automations.
