# Trino Distributed SQL Resource Groups, Fault-Tolerant Execution & Iceberg Pack

Original Apache-2.0 engineering runbook covering Trino resource-group concurrency isolation, fault-tolerant exchange spooling, Iceberg compaction, and JVM G1GC.

## Included Skills
- `resource-groups-and-memory-pool-caps` - Resource Groups & Per-Query Memory Guardrails
- `fault-tolerant-execution-and-iceberg-maintenance` - Fault-Tolerant Exchange Spooling & Iceberg Table Maintenance

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9d607ae247547bd4893b8807d17b6069560d16cc13f3e7139185b75b6d65ee15`)
- Verified `stateRoot`: `sha256-cc8ce55dc4e85378cef108e8953902a1aff45b0616f9748c9a2202e1557898bc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/trino-presto-spill-resource-groups-iceberg-pack/build.mjs
node examples/trino-presto-spill-resource-groups-iceberg-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
