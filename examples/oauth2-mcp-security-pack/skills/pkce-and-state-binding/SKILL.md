---
name: pkce-and-state-binding
description: Enforce OAuth 2.1 PKCE S256, redirect URI exact matching, and cryptographic state/nonce binding for MCP and AI agent clients.
---

# OAuth 2.1 PKCE S256 and State Binding

## Required Invariants

1. Every authorization code flow MUST send `code_challenge_method=S256` and reject `plain` or omitted `code_challenge` values. Never downgrade PKCE to support legacy clients.
2. Authorization servers MUST match `redirect_uri` by exact byte-for-byte comparison (scheme, host, port, path) rather than prefix or wildcard matching. Loopback redirects (`http://127.0.0.1:<port>/callback`) may vary only in the ephemeral port per RFC 8252 Section 7.3.
3. Bind `state` to the initiating browser session with at least 128 bits of CSPRNG entropy (`crypto.randomBytes(16)`), verify it in constant time on callback, and invalidate it immediately after single use to prevent login CSRF and authorization code injection.
4. Reject authorization codes presented without the matching `code_verifier` or replayed after first redemption; if a code replay is detected, revoke all access and refresh tokens previously issued from that authorization code.

## Audit Checklist

- Verify `code_verifier` length is between 43 and 128 unreserved ASCII characters (`[A-Za-z0-9-._~]`) and is generated fresh per login attempt.
- Confirm the callback handler rejects missing or mismatched `state` before calling the token endpoint.
- Confirm `iss` (RFC 9207) is checked against the expected authorization server issuer to prevent mix-up attacks across multi-tenant identity providers.
- Ensure no authorization code or `code_verifier` is logged to stdout, crash reporters, or shared agent transcripts.
