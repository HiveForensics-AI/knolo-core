---
name: pkce-and-jwt-profile-machine-auth
description: Prefer Authorization Code + PKCE for interactive apps and signed JWT-profile assertions for machine-to-machine workloads.
---
# Zero-Secret PKCE & Signed JWT-Profile Service Authentication

## Operational Guidance
- Disable implicit and password grant flows globally; enforce Authorization Code + PKCE (`S256`) for SPAs/native apps and short-lived access tokens (`15m`) with rotating refresh tokens.
- Authenticate backend services with ZITADEL JWT-profile private keys (`private_key_jwt` signed RS256/EdDSA assertions) instead of static client secrets, rotating service keys on a 90-day cadence via the Management API.
