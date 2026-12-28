# Google Cloud AlloyDB Columnar Engine, Read-Pool Sizing & Fast Failover Knowledge Pack

High-performance PostgreSQL cloud operations for Google Cloud AlloyDB hybrid HTAP columnar engine memory budgets, read-pool isolation, and Auth Proxy IAM.

## Included Skills
- `alloydb-columnar-engine-and-htap` - Columnar Engine Memory Sizing, Auto-Columnarization & HTAP Query Verification
- `alloydb-read-pools-and-ha-failover` - Workload-Isolated Read Pools, HA Primary Failover & Connection Pool Limits
- `alloydb-auth-proxy-iam-and-pitr` - AlloyDB Auth Proxy / Language Connectors, IAM Auth & Continuous Backup Retention

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4ae1efa969ff45bf1f6d807262f8d4e490171a94ad74d7422c93606e3042e2a3`)
- Verified `stateRoot`: `sha256-a039f98361754586377107a1543face55cfe6464268972f8ee3239dfc6fd573c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gcp-alloydb-columnar-pool-pack/build.mjs
node examples/gcp-alloydb-columnar-pool-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
