---
name: dist-idempotency-keys-fencing
description: Storing Idempotency-Key with request payload hash, handling concurrent in-flight duplicates, and monotonic fencing tokens.
---

# API Idempotency Keys, Request-Hash Verification & Fencing Tokens

## Safe Retries & Lock Fencing
- Scope `Idempotency-Key` records to `(tenant_id, endpoint, key)` with a stored SHA-256 request-body hash: return `422/409` if a client reuses a key with different parameters, `409` if still in-flight, and the saved deterministic response on retry.
- Never rely on wall-clock TTL leases alone for mutual exclusion on storage writes: pair locks with monotonically increasing **fencing tokens** validated by the storage layer so a GC-paused stale leader cannot overwrite a newer leader's write.
