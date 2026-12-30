# Project Nessie Git-Like Apache Iceberg Catalog, Branch Isolation & Commit GC Knowledge Pack

Original Apache-2.0 engineering runbook covering Project Nessie branch-per-ETL Iceberg pipelines, atomic multi-table merges, version-store HA, and garbage collection.

## Included Skills
- `branch-per-etl-and-atomic-multi-table-merges` - Branch-Per-ETL Isolation & Atomic Multi-Table Iceberg Merges
- `version-store-persistence-and-authz` - Production Version-Store Persistence & CEL Branch Governance
- `nessie-gc-and-unreferenced-file-expiry` - Branch-Aware Nessie GC & Safe Object-Storage Expiry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3d00252f2a5cf92c7128895361f9533f5206a0fe488412770e0426fd4b76824a`)
- Verified `stateRoot`: `sha256-ea645470dd047326b51bd8e0a599e8ead91bbce9a886245050cdb137eaa35d88`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nessie-iceberg-git-data-catalog-pack/build.mjs
node examples/nessie-iceberg-git-data-catalog-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
