---
name: websec-csp-nonce-trusted-types
description: Replacing unsafe-inline with per-request cryptographic nonces, strict-dynamic, and frame-ancestors clickjacking protection.
---

# Strict Nonce-Based CSP, Trusted Types & DOM XSS Elimination

## XSS & Clickjacking Containment
- Deploy strict CSP with per-response cryptographic nonces (`script-src 'nonce-<random>' 'strict-dynamic'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`) instead of weak host allowlists or `'unsafe-inline'`.
- Ban raw HTML injection sinks (`innerHTML`, `dangerouslySetInnerHTML`) unless sanitized through a strict allowlist parser (DOMPurify) backed by Trusted Types.
