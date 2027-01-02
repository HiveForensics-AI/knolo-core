---
name: cursor-pagination-and-idempotent-writes
description: Replace offset pagination with opaque keyset cursors and protect writes with ETag / If-Match preconditions.
---
# Keyset Cursor Pagination, ETags & Conditional Updates

## Stable Pagination & Concurrency
- Use opaque, base64url-encoded keyset cursors bound to a deterministic total order `(created_at, id)` instead of `OFFSET/LIMIT`, preventing duplicate or skipped items under concurrent inserts.
- Protect mutable resources from lost updates by returning strong `ETag` headers and requiring `If-Match` preconditions (`412 Precondition Failed` on stale writes).
- Support `Idempotency-Key` headers on `POST` resource creation endpoints with payload hash verification (`409 Conflict` if the same key is reused with different parameters).
