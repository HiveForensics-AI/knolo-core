# Turso / libSQL Embedded Replicas, Read-Your-Writes Sync & Edge Schema Migrations Knowledge Pack

Edge SQLite architecture standards for Turso/libSQL embedded replicas, write-forwarding latency, sync_interval tuning, and safe zero-downtime migrations.

## Included Skills
- `libsql-embedded-replica-sync-and-ryw` - Embedded Replica Local Reads, Read-Your-Writes Guarantees & Sync Intervals
- `libsql-transactions-and-batch-roundtrips` - Interactive vs Batch Transactions, Network Round-Trip Reduction & Parameter Binding
- `libsql-token-scoping-and-migrations` - Read-Only vs Read-Write Scoped Tokens, Database-Per-Tenant & Migration Ordering

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 13f1e511a57aa465420aa093ef2972b37916ac092565c5d9dac31933bd0d922f`)
- Verified `stateRoot`: `sha256-e75d51576d9a511d0d7ac2d9754710c4ce17887e1bdb491914bfba4a06e2cfed`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/turso-libsql-embedded-replicas-pack/build.mjs
node examples/turso-libsql-embedded-replicas-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
