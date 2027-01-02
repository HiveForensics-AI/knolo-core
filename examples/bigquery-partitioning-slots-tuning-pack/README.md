# BigQuery Partitioning, Clustering, Slot Reservations & Query Cost Control Knowledge Pack

Original Apache-2.0 engineering runbook covering BigQuery partition pruning, clustered column ordering, BI Engine / slot reservations, and shuffle anti-patterns.

## Included Skills
- `partition-pruning-and-require-filter` - BigQuery Partitioning, require_partition_filter & Clustering Order
- `slot-contention-and-shuffle-tuning` - BigQuery Slot Autoscaling, Shuffle Skew & Join Ordering
- `storage-write-api-and-physical-billing` - Storage Write API Ingestion & Physical vs Logical Storage Billing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a5354b1113b0f9ac96e0e6808b0836a3f8095b1e6eee408bac9c15389c49449d`)
- Verified `stateRoot`: `sha256-1b6c2c99df2527a177117423f669f393d7e167ea7d666dc8c17a219df827a218`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bigquery-partitioning-slots-tuning-pack/build.mjs
node examples/bigquery-partitioning-slots-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
