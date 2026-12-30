# PgCat Rust PostgreSQL Connection Pooler, Read-Replica Load Balancing & Zero-Downtime Failover Knowledge Pack

Original Apache-2.0 engineering runbook covering PgCat transaction-mode pooling, replica health-check banning, shard-key routing, and live reload observability.

## Included Skills
- `replica-load-balancing-and-ban-time` - Read-Replica Load Balancing & Automatic Health-Check Banning
- `transaction-pooling-and-prepared-statements` - Transaction-Mode Pooling, Prepared Statements & Checkout Caps
- `online-config-reload-and-prometheus-metrics` - Zero-Downtime Config Reloads & Prometheus Pool Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 159ba60c958626e3a1fbd40cde149db52329210c830d45554d9b4d1eec2ec69e`)
- Verified `stateRoot`: `sha256-eb37244aac95c64b523b45d790bf455b41673457acf716bfde675a87c5e71970`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgcat-rust-postgres-pooler-sharding-pack/build.mjs
node examples/pgcat-rust-postgres-pooler-sharding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
