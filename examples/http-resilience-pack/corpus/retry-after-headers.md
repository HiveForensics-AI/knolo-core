# Honoring HTTP Retry-After Headers

- When an upstream returns `429 Too Many Requests` or `503 Service Unavailable` with a `Retry-After` header (RFC 9110 Section 10.2.3), prefer `Retry-After` over the local backoff schedule.
- Support both delay-seconds (`Retry-After: 120`) and IMF-fixdate HTTP-date formats.
- Clamp parsed delays to the caller's remaining deadline budget; if `Retry-After` exceeds the remaining budget, fail fast instead of sleeping past the request timeout.
- Treat negative, unparseable, or wildly out-of-range `Retry-After` values as invalid and fall back to capped exponential backoff with jitter.
