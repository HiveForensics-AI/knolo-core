---
name: pkce-exact-redirect-and-refresh-rotation
description: Close authorization-code interception and stolen refresh-token replay vectors.
---
# Mandatory S256 PKCE, Exact redirect_uri & Refresh Token Reuse Detection

## Operational Guidance
- Enforce S256 PKCE for all authorization-code flows (public and confidential clients), exact string redirect_uri matching with zero wildcards, and strict state/nonce validation.
- Rotate refresh tokens on every use and revoke the entire token family immediately if a previously used refresh token is replayed.
