---
name: zedtokens-and-consistency-modes
description: Prevent the Zanzibar new-enemy problem by storing SpiceDB ZedTokens alongside mutated domain resources.
---
# ZedToken Consistency & Preventing the New-Enemy Problem

## Operational Guidance
- Persist the ZedToken returned by SpiceDB WriteRelationships alongside the corresponding domain record and pass at_least_as_fresh(zedToken) on CheckPermission calls so freshly revoked access never reads stale cache entries.
- Avoid defaulting every read path to fully_consistent (which bypasses dispatch caches and hits the datastore on every check); reserve fully_consistent strictly for high-stakes admin revocations and use minimize_latency only for non-sensitive UI hints.
