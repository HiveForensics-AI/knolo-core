# dlt (data load tool) Python Incremental Ingestion, Schema Contracts, Merge Write-Dispositions & State Sync Pack

Original Apache-2.0 engineering runbook covering dlt incremental cursors, merge/dedup strategies, strict schema contracts, and Airflow/GitHub Actions/K8s pipeline deployment.

## Included Skills
- `incremental-cursors-and-idempotent-merge-loads` - Replay-Safe Incremental Cursors & Merge Write Dispositions
- `schema-contracts-and-pii-column-hints` - Schema Evolution Contracts & Data-Type Guardrails
- `staging-buckets-and-state-restoration` - Parquet Staging Buckets & Stateless Runner State Sync

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5de2acaeca5b2351a27251fd821bdbe8040a4b824678a19254b680015794ebf7`)
- Verified `stateRoot`: `sha256-020836213b201ad49f125f6c1f5a1f7369668cec93f753b9ee219abaaa2f9c10`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dlt-python-data-load-tool-incremental-pipelines-pack/build.mjs
node examples/dlt-python-data-load-tool-incremental-pipelines-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
