# Apache Flink Kubernetes Operator Application Mode, RocksDB Incremental Checkpoints & Zero-Loss Upgrades Knowledge Pack

Original Apache-2.0 engineering runbook covering FlinkDeployment CRDs, Kubernetes HA ConfigMaps, RocksDB incremental S3 checkpoints, and savepoint upgradeMode hygiene.

## Included Skills
- `application-mode-and-savepoint-upgrades` - Flink Operator Savepoint Upgrades & Application-Mode Isolation
- `rocksdb-incremental-checkpoints-and-ha` - Kubernetes HA Metadata & RocksDB Incremental Checkpoints
- `flink-autoscaler-and-backpressure-hygiene` - Flink Operator Autoscaler Tuning & Partition Alignment

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8e78a8bc2a29cdf3baf33d09a0d7577b0dd6d4d31050cd15511b839aff406deb`)
- Verified `stateRoot`: `sha256-016319486a0e148b0b00025daadbc66d4bc403df61a52528b1da57a2cb52cffe`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/flink-operator-kubernetes-savepoints-ha-pack/build.mjs
node examples/flink-operator-kubernetes-savepoints-ha-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
