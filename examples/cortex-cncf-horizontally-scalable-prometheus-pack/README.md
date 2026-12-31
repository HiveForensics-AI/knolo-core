# CNCF Cortex Horizontally Scalable Prometheus Storage, Blocks Engine, Ingester Rings & Multi-Tenant Limits Pack

Original Apache-2.0 engineering runbook covering CNCF Cortex Blocks storage, Consul/Memberlist ring gossip, per-tenant runtime overrides, and compactor/store-gateway scaling.

## Included Skills
- `blocks-storage-and-memberlist-ring-hygiene` - Cortex Blocks Engine, Memberlist Gossip & Zone Awareness
- `tenant-runtime-overrides-and-shuffle-sharding` - Shuffle-Sharding & Dynamic Per-Tenant Limit Overrides
- `query-frontend-caching-and-compactor-health` - Query-Frontend Caching & Compactor Backlog Alerts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ceb32136e7dc0cd6d3cbd72b41375002543c661c03cec6d8d8aa2b60d6fba741`)
- Verified `stateRoot`: `sha256-819a08afdd3ffa43f19affb4790df4e9c9e28ecce63ae49200351c53d2cd628d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cortex-cncf-horizontally-scalable-prometheus-pack/build.mjs
node examples/cortex-cncf-horizontally-scalable-prometheus-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
