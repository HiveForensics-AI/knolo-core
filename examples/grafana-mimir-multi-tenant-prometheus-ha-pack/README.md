# Grafana Mimir Multi-Tenant Prometheus Long-Term Storage, Compactor Split-and-Merge & Per-Tenant Limits Knowledge Pack

Original Apache-2.0 engineering runbook covering Grafana Mimir microservices/monolithic scaling, ingester HA deduplication, store-gateway bucket indexing, and per-tenant cardinality limits.

## Included Skills
- `per-tenant-cardinality-and-ingestion-limits` - Per-Tenant Cardinality Caps & Runtime Override Hygiene
- `zone-aware-ingester-replication-and-wal-rollout` - Zone-Aware Ingester Replication & Rollout-Operator Safety
- `compactor-split-and-merge-and-query-sharding` - Split-and-Merge Compaction, Bucket Index & Query Sharding

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8d80d0472f69374994c67e2ddae984ca2eb2ab316db027a3883579d1bf8fac4c`)
- Verified `stateRoot`: `sha256-602d86d7c329bc296c43c75a9af27610befdd5e3ea2af42699709b7580a861e4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/grafana-mimir-multi-tenant-prometheus-ha-pack/build.mjs
node examples/grafana-mimir-multi-tenant-prometheus-ha-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
