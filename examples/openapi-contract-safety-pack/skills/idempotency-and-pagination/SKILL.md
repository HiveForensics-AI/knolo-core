# Write Idempotency and Cursor Pagination Contracts

Use this checklist when designing or auditing mutating endpoints and list endpoints in an OpenAPI specification.

## Idempotency-Key contract for writes

Non-idempotent `POST` operations (payments, order creation, job submission, webhook dispatch) should document and enforce an `Idempotency-Key` header so client retries after timeouts do not create duplicate side effects.

- Scope keys by authenticated caller (tenant or account) and operation path so two tenants cannot collide on the same key.
- Hash the canonical request payload (method, path, and body) alongside the key. If the same `Idempotency-Key` arrives with a different payload, reject it with `422 Unprocessable Content` or `409 Conflict` instead of replaying a mismatched response.
- If a duplicate request arrives while the first request is still running, return `409 Conflict` (optionally with `Retry-After`) instead of starting a second execution.
- Store the final status code, response headers, and response body for a documented retention window (commonly 24 hours) and replay the exact original response on retries within that window.
- Never persist failed `5xx` server errors or transient `429` responses as permanent cached idempotency results unless the handler cannot safely retry; otherwise clients get stuck receiving the cached failure.

## Stable cursor pagination

Offset pagination (`offset` + `limit`) skips or duplicates rows when records are inserted or deleted while a client pages through results. Prefer opaque cursor pagination for public APIs.

- Document `cursor` (or `starting_after` / `page_token`) as an opaque string. Clients must not construct or parse cursor internals.
- Define a deterministic total order with a unique tie-breaker column (for example `(created_at DESC, id DESC)`) so items sharing the same timestamp never shift across page boundaries.
- Bound `limit` explicitly in OpenAPI (`minimum: 1`, `maximum: 100`, explicit `default`) and return `400` or `422` when out of range instead of silently returning unbounded rows.
- Return `next_cursor` (nullable string or omitted when exhausted) and `has_more` (boolean) consistently across every list endpoint.
- Reject malformed or expired cursors with a clear `400 Bad Request` Problem Details response rather than falling back to page 1 silently.
