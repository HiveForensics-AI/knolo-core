---
name: two-phase-pending-and-linked-chains
description: Use TigerBeetle two-phase transfers and linked flag chains for atomic holds, captures, and multi-leg fee splits.
---
# Two-Phase Holds, Timeouts & Atomic Linked Transfer Chains

## Operational Guidance
- Model payment authorizations as `pending` transfers with a strict `timeout` in seconds, then settle with `post_pending_transfer` (supporting partial capture) or release early via `void_pending_transfer` so expired holds never freeze customer balances indefinitely.
- Chain multi-leg settlements (principal + platform fee + tax leg) using the `linked` flag on every transfer except the final leg so either all legs commit atomically or the entire chain rolls back cleanly on any invariant failure.
