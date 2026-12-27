# Airbyte & Fivetran CDC Replication, Schema-Drift Alerts & Incremental Sync Cursors Knowledge Pack

ELT data-ingestion operations for Airbyte/Fivetran log-based CDC slots, schema-evolution change policies, deduped incremental syncs, and MAR/compute cost control.

## Included Skills
- `airbyte-cdc-slot-safety-and-heartbeats` - Log-Based CDC Replication Slots, WAL Bounds & Low-Activity Heartbeat Tables
- `airbyte-schema-drift-and-sync-modes` - Explicit Schema-Change Policies, Incremental Deduped Syncs & Cursor Tie-Breaking
- `airbyte-pii-column-hashing-and-retries` - Column-Level PII Hashing/Exclusion, Sync SLA Alerting & Isolated Staging Schemas

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 347d85904db84e7d7bedb11e1e57d09527722d5e6d86f7b4ac40f8e13d51feb0`)
- Verified `stateRoot`: `sha256-a70c3716b1afe4e411cf9197562af39ae745ef3886bff76bfb57109357f68f1c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/airbyte-cdc-schema-drift-pack/build.mjs
node examples/airbyte-cdc-schema-drift-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
