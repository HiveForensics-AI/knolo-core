---
name: github-apps-rate-limits-and-conditional-etags
description: Avoid GitHub API bans and 403 secondary rate limits by honoring Retry-After, serializing mutating calls, and using conditional ETag/If-None-Match headers.
---
# Rate-Limit Discipline & ETag Caching

## API Citizenship
- Honor `Retry-After` and `x-ratelimit-reset` headers on HTTP `403`/`429` responses immediately (never tight-loop retries, which extends secondary abuse rate-limit bans).
- Serialize mutating REST/GraphQL requests (`POST`/`PATCH`/`PUT` creating issues, PR comments, or checks) to <=1 request/second per installation with jittered backoff, and prefer GraphQL batching for read-heavy queries.
- Send `If-None-Match` (`ETag`) headers on polled endpoints—`304 Not Modified` responses do **not** count against your primary hourly rate limit.
