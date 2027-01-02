---
name: cicd-expand-contract-rollbacks
description: Guaranteeing instant rollback safety via ExpandContractMigration (additive schema/API first, destructive drop in a later release).
---

# Backward-Compatible ExpandContractMigration & Instant Artifact Rollback

## Zero-Downtime Rollback Contract
- Execute every database schema or wire-protocol change via ExpandContractMigration: (1) deploy additive columns/fields readable by N-1 and N; (2) dual-write & backfill; (3) switch reads to the new field; (4) drop the legacy column only in a subsequent release after rollback window closes.
- Roll back by re-pointing to the previous immutable built artifact digest rather than rebuilding from reverted source on a hot incident.
