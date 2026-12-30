# JuiceFS Distributed POSIX Storage, Metadata Engine Sizing & Local SSD Cache Tuning Knowledge Pack

Original Apache-2.0 engineering runbook covering JuiceFS Redis/TiKV/PostgreSQL metadata engines, NVMe read/writeback caching, trash/GC compaction, and CSI pod mounts.

## Included Skills
- metadata-engine-selection-and-backups - JuiceFS Metadata Engine Sizing & Scheduled Dumps
- nvme-cache-and-writeback-durability - Local NVMe Cache Sizing & Writeback Durability Tradeoffs
- trash-retention-gc-and-csi-mounts - Trash Retention, Orphan Chunk GC & CSI Mount Stability

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: 4c64207da00302e25e57263109fc8ef84a8b7d2d69776ec4e2cbdef865a0e77c)
- Verified stateRoot: sha256-6fdca792c29a002a2fec8017332d353c4bc72e6c4af1c9093e9c0f5fd6f922fe
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/juicefs-posix-object-metadata-storage-pack/build.mjs
node examples/juicefs-posix-object-metadata-storage-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
