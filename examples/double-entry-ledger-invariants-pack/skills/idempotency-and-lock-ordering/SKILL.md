---
name: idempotency-and-lock-ordering
description: Prevent duplicate postings, idempotency-key payload drift, and concurrent transfer deadlocks using payload-digest fencing and canonical account-ID lock ordering.
license: Apache-2.0
---

# Idempotency Keys and Serialization Fences

## Idempotency Key + Payload Fingerprint Invariant

Network retries, webhook redeliveries, and worker restarts routinely submit the same ledger command more than once. Bind every mutating posting command to an explicit caller-supplied `idempotencyKey` stored in a unique index alongside a canonical SHA-256 digest of the normalized posting legs and metadata:

1. **First delivery**: validate and commit the journal entry plus the `(idempotencyKey, payloadDigest, entryId)` record atomically in the same transaction.
2. **Exact retry (same key, identical `payloadDigest`)**: return the previously committed `entryId` without appending a duplicate journal entry.
3. **Conflicting reuse (same key, different `payloadDigest`)**: fail closed with `IDEMPOTENCY_PAYLOAD_MISMATCH`. Never silently return the earlier entry when amount, currency, or accounts changed.

## Deadlock-Free Canonical Account Lock Ordering

When two concurrent transfers touch overlapping accounts in opposite directions (`A -> B` and `B -> A`), locking accounts in leg order causes cyclic wait deadlocks.

Always deduplicate and sort all touched account IDs in strict deterministic ascending byte/code-unit order before acquiring row locks (`SELECT ... FOR UPDATE`) or checking balance constraints:

```text
transfer(acct_b -> acct_a): acquire locks in order [acct_a, acct_b]
transfer(acct_a -> acct_b): acquire locks in order [acct_a, acct_b]
```

Because every transaction acquires locks along the same total order, circular wait is mathematically impossible.

## Overdraft and Balance Fence

Enforce non-negative balance policies (such as customer wallet accounts that cannot go below `0n`) strictly inside the serialized transaction after acquiring the ordered account locks, never in an unlocked pre-check before the transaction starts.

## Failure Modes Prevented

- **Double-spend via retry**: processing the same payout or capture twice after a client timeout.
- **Silent parameter corruption**: reusing a stale idempotency key with a different amount and receiving a false success response.
- **Concurrent transfer deadlocks**: opposite-direction transfers locking rows in conflicting orders.
- **TOCTOU overdraft race**: two simultaneous withdrawals both passing an unlocked balance check.
