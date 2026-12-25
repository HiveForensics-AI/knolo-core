# Snowflake Virtual Warehouses, Micro-Partition Pruning & Cost Governance Knowledge Pack

Original Apache-2.0 engineering runbook covering Snowflake micro-partition clustering depth, warehouse auto-suspend sizing, and resource monitor FinOps controls.

## Included Skills
- `micro-partition-pruning-and-clustering` - Micro-Partition Pruning, Clustering Keys & Search Optimization
- `warehouse-sizing-and-spilling` - Virtual Warehouse Sizing, Concurrency & Local/Remote Spill Control
- `resource-monitors-and-time-travel-cost` - Resource Monitors, Statement Timeouts & Time Travel Storage Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6bc1956f8b9d9a9d6e464c60494bce735c225ab443a5d5e22ad78fd77d2f67b9`)
- Verified `stateRoot`: `sha256-5191f921ba922fafccffeeaccca011183ec5acac6bfe9415719bd88be9132ba7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/snowflake-warehouse-clustering-cost-pack/build.mjs
node examples/snowflake-warehouse-clustering-cost-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
