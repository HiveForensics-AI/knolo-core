---
name: token-storage-and-rotation
description: Protect OAuth access and refresh tokens with rotation, reuse detection, OS keychain storage, and transcript redaction.
---

# Token Storage, Refresh Rotation, and Redaction

## Required Invariants

1. Issue short-lived access tokens (5-15 minutes) and rotate refresh tokens on every use for public clients (CLI agents, desktop IDEs, local MCP hosts).
2. Implement refresh token family tracking: if a previously rotated refresh token is presented a second time, immediately revoke the entire token family and force interactive re-authentication.
3. Store local client tokens in the OS credential store (macOS Keychain, Windows DPAPI or Credential Manager, Linux Secret Service) or an owner-only (`0600`) encrypted file outside the project workspace, never inside git repositories or Knolo Knowledge Images.
4. Redact bearer headers and token fields before writing audit logs, MCP trace dumps, or shareable Knolo query receipts.

## Audit Checklist

- Verify `knolo-box export` runs without `--allow-private` so private agent memory and local transcripts are never bundled into a redistributable pack.
- Confirm token revocation endpoints (RFC 7009) invalidate both the submitted token and its associated refresh family.
- Reject tokens passed in URL query strings; accept bearer tokens only in the `Authorization` HTTP header (RFC 6750 Section 2.1).
- Run automated secret scanning in CI on every PR and Knowledge Pack fixture before publication.
