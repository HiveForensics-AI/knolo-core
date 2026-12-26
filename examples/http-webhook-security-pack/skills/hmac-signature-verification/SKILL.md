---
name: hmac-signature-verification
description: Verify webhook HMAC signatures on raw request bytes with constant-time comparison and dual-secret rotation.
---

# HMAC Signature Verification for Incoming Webhooks

## Core Rules

1. **Verify over the exact raw request bytes.** Never parse JSON and re-serialize it before computing the HMAC digest. Whitespace, key ordering, and Unicode escape differences will break valid signatures or create canonicalization bypasses.
2. **Use constant-time comparison.** Compare the computed digest and the received signature with `crypto.timingSafeEqual`. First decode both digests into fixed-length byte buffers and check that `computed.length === received.length` before calling `timingSafeEqual`, because `timingSafeEqual` throws a `RangeError` on mismatched buffer lengths.
3. **Pin the hash algorithm.** Never let an attacker-controlled header select the MAC algorithm (such as downgrading to `md5` or `none`). Hard-code `sha256` (or the provider's documented algorithm) in server configuration.
4. **Support zero-downtime secret rotation.** Accept signatures computed with either the current signing secret or the previous active secret during a bounded rotation window (for example, 24 hours), then retire the old secret.
5. **Fail closed on missing or malformed headers.** Reject requests with missing signature headers, multiple conflicting signature headers, non-hex or non-base64 encodings, or empty secrets with HTTP `401 Unauthorized`.

## Verification Checklist

- Raw body middleware captures the untouched `Buffer` prior to `express.json()` or framework body parsing.
- Invalid signature returns `401` without leaking the expected digest in response bodies or logs.
- Truncated, extended, or uppercase/malformed hex signatures are rejected without throwing unhandled exceptions.
- Secret rotation tests pass with both primary and secondary secrets and fail after the retired secret is removed.
