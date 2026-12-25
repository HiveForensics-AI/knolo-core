---
name: rate-limiting-and-deprecation-headers
description: Enforce multi-tier rate limits with standard RateLimit headers and RFC 8594 Sunset deprecation policies.
---
# Token-Bucket Rate Limiting, Retry-After & Sunset Deprecation

## Fair Rate Limiting & Lifecycle
- Enforce atomic token-bucket or sliding-window limits keyed by authenticated principal and route class, returning `429 Too Many Requests` with `Retry-After` and IETF `RateLimit-Limit`/`RateLimit-Remaining`/`RateLimit-Reset` headers.
- Announce breaking deprecations via `Deprecation` and `Sunset` (RFC 8594) headers plus `Link: <...>; rel="successor-version"` well before retirement, and track remaining caller traffic per version.
