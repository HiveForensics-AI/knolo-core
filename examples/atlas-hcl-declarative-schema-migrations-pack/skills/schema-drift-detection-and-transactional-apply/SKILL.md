---
name: schema-drift-detection-and-transactional-apply
description: Detect out-of-band manual schema edits before applying migrations and manage transaction modes explicitly.
---
# Drift Detection & Controlled Production Apply Modes

## Operational Guidance
- Inspect target databases with atlas schema inspect / drift checks before production rollouts so ad-hoc manual ALTER TABLE hotfixes are reconciled into code first.
- Use atlas migrate apply --tx-mode file (or --tx-mode none only for files containing CREATE INDEX CONCURRENTLY) with explicit lock timeouts and revision-schema separation.
