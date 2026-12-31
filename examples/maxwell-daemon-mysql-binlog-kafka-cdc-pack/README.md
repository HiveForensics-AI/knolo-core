# Maxwell's Daemon MySQL Binlog-to-Kafka/Kinesis CDC, Schema Tracking DB, Bootstrapping & Position Recovery Pack

Original Apache-2.0 engineering runbook covering Maxwell row-based binlog CDC, schema history database durability, online table bootstrapping, and GTID failover recovery.

## Included Skills
- `row-binlog-gtid-and-schema-database-durability` - MySQL ROW Binlog Prerequisites, GTID & Schema DB Durability
- `explicit-table-filters-and-safe-bootstrapping` - Explicit Table Allowlists & Non-Blocking Online Bootstraps
- `kafka-partitioning-and-prometheus-lag-alerts` - Primary-Key Partition Ordering & Lag Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2bed28a8bc4322762ddd593ce1590567d229b3394917d56a4acf4f9cda5f100a`)
- Verified `stateRoot`: `sha256-0a7d00bd172e6928a1493ba3d0c45d19e679143abb42298351efdf1e2f3e50b2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/maxwell-daemon-mysql-binlog-kafka-cdc-pack/build.mjs
node examples/maxwell-daemon-mysql-binlog-kafka-cdc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
