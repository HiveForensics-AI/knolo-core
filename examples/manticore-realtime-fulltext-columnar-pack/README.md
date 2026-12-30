# Manticore Search Real-Time Indexes, Galera Replication & Columnar Filtering Knowledge Pack

Original Apache-2.0 engineering runbook covering Manticore RT table RAM/disk chunk flushing, Galera multi-node replication, Buddy/JSON queries, and secondary index tuning.

## Included Skills
- `rt-table-ram-chunk-and-optimize` - Real-Time Table RAM Chunks, Optimize Cutoff & Binlog Durability
- `columnar-storage-and-secondary-indexes` - Columnar Attribute Storage & Secondary Index Filtering
- `galera-cluster-replication-and-backups` - 3-Node Replication Clusters & Online manticore-backup Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d782139daf07437fc26bf5e38dae0c043a672a1adb8cbb0231c0dd6d1b7a65f1`)
- Verified `stateRoot`: `sha256-af5b9f94eeb2fd7e9de933155b91706e6c2a2647f83617af9cdf5611abc67d69`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/manticore-realtime-fulltext-columnar-pack/build.mjs
node examples/manticore-realtime-fulltext-columnar-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
