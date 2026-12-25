---
name: tls-13-hostname-san-validation
description: Enforcing TLS 1.2+/1.3, SAN-only hostname checks, and preventing InsecureSkipVerify or cross-tenant SNI confusion.
---

# TLS 1.3 Strict Enforcement, SAN Hostname Verification & SNI Safety

## Handshake Verification Invariants
- Enforce minimum TLS 1.2 (prefer TLS 1.3 with AEAD ciphers only), disable TLS compression and session-ticket reuse without key rotation, and ban `InsecureSkipVerify` / `NODE_TLS_REJECT_UNAUTHORIZED=0` in production code via static CI checks.
- Validate peer identities against Subject Alternative Name (`SAN` DNS/IP/URI) fields rather than deprecated Common Name (`CN`), and verify HTTP `Host` header matches the authenticated SNI/certificate when coalescing HTTP/2 connections.
