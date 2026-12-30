---
name: double-entry-flags-and-idempotent-ids
description: Design TigerBeetle ledger accounts with balance-invariant flags, 128-bit time-ordered IDs, and batched transfer submission.
---
# Double-Entry Invariants & Strictly Monotonic 128-Bit IDs

## Operational Guidance
- Enforce balance constraints directly in the ledger using `debits_must_not_exceed_credits` (liability/customer accounts) or `credits_must_not_exceed_debits` (asset/escrow accounts) so overdrafts fail atomically inside TigerBeetle without application-level race conditions.
- Generate deterministic, time-ordered 128-bit TigerBeetle IDs (timestamp + random) before submitting and retry safely on network timeouts—duplicate IDs return `exists` rather than double-posting—while batching up to 8,189 transfers per RPC for peak throughput.
