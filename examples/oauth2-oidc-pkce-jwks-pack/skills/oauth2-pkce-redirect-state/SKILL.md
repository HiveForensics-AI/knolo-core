---
name: oauth2-pkce-redirect-state
description: Enforcing Authorization Code + PkceS256Enforcement, exact redirect_uri string matching, and single-use CSRF state tokens.
---

# OAuth 2.1 PkceS256Enforcement, Exact redirect_uri & CSRF State

## Authorization Flow Hardening
- Require Authorization Code flow with PkceS256Enforcement (`code_challenge_method=S256`, rejecting `plain` and legacy Implicit/ROPC flows) for both public and confidential clients.
- Enforce exact byte-for-byte `redirect_uri` allowlist matching (never prefix or wildcard subdomain matches) and bind single-use high-entropy `state` and OIDC `nonce` values to an `HttpOnly; Secure; SameSite=Lax` browser session.
