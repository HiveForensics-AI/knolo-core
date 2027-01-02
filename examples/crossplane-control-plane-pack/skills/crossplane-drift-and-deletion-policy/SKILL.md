# Crossplane Drift Reconciliation & DeletionPolicy Safety

## Operational Rules
- Default stateful databases, storage buckets, and KMS keys to `deletionPolicy: Orphan` in production Compositions so accidental Claim deletion never wipes customer data.
- Use `managementPolicies: ["Observe"]` when importing existing brownfield infrastructure until drift diffs are verified clean, then promote to full lifecycle management.
- Tune `--poll-interval` conservatively on large fleets (for example 10m–30m) to balance drift detection speed against cloud API rate budgets.
- Alert on managed resources staying `SYNCED=False` or `READY=False` beyond two reconciliation intervals so failed mutations are triaged immediately.

## Verification Checklist
- Audit production managed resources for `deletionPolicy: Orphan` on stateful data stores.
- Confirm zero managed resources remain stuck in `SYNCED=False` during steady-state reconciliation.\n