---
name: oidc-pkce-and-redirect-allowlists
description: Harden Casdoor OIDC application registrations with exact redirect URIs, PKCE S256, and short access tokens.
---
# Casdoor OIDC PKCE Enforcement & Exact Redirect Hygiene

## Operational Guidance
- Register exact HTTPS callback URIs per Casdoor Application (never broad wildcard domains), require PKCE (S256) for public SPA/mobile clients, and disable implicit/password grant flows in production.
- Keep JWT access token expireInHours short (for example 1 hour or less) while pairing refresh tokens with strict audience (aud) and issuer (iss) checks on every resource server.
