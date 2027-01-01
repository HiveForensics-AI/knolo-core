# Grafana Mimir Distributed Prometheus Ingester Ring, Compactor & Tenant Limits Pack

Original Apache-2.0 engineering runbook covering Mimir zone-aware ingester replication, per-tenant active-series limits, S3 block compaction, and query-frontend caching.

## Included Skills
- `zone-aware-ingesters-and-tenant-limits` - Zone-Aware Ingester Replication & Per-Tenant Cardinality Caps
- `query-frontend-caching-and-compactor-sharding` - Query-Frontend Result Caching & Compactor Sharding

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fcd7f437cf921375d3b1fb49d903007cdd0856913e8f881e63d2e70b00286301`)
- Verified `stateRoot`: `sha256-17b8abec60d5cd69af6955ef8821c0d069f1915a507ead67d8ee8c0b9cf5264d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/grafana-mimir-ingester-compactor-ha-ops-pack/build.mjs
node examples/grafana-mimir-ingester-compactor-ha-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
