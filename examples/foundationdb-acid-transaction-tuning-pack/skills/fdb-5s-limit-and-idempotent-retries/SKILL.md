---
name: fdb-5s-limit-and-idempotent-retries
description: Handle FoundationDB 5-second transaction timeouts and commit_unknown_result (1021) safely with idempotent retry loops.
---
# FoundationDB 5-Second Limit & Idempotent Retry Loops

## Transaction Contract
- Keep every `foundationdb` transaction well under the hard 5-second MVCC window and 10 MB write-set cap by paginating large scans using continuation keys across separate transactions.
- Always drive retries through `tr.on_error(err)` and treat `commit_unknown_result` (error 1021) as ambiguous: persist a client-generated idempotency key inside the transaction to detect whether a prior attempt already committed.
- Never perform external RPCs or slow disk I/O inside an open FoundationDB transaction.
