# CNCF TiKV Distributed Transactional KV Store, Multi-Raft Region Balancing, Placement Driver & BR Backups Knowledge Pack

Original Apache-2.0 engineering runbook covering TiKV Multi-Raft PD scheduling, RocksDB Titan/Raftstore tuning, MVCC garbage collection, and RawKV/TxnKV client isolation.

## Included Skills
- `placement-driver-location-labels-and-raft-quorum` - Placement Driver Topology Labels & Multi-Raft Quorum Safety
- `raftstore-threads-and-mvcc-gc-safepoint` - Raftstore Thread Tuning & MVCC Garbage Collection Hygiene
- `region-hotspot-splitting-and-online-scale-in` - Hotspot Region Mitigation & Safe Store Decommissioning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d1dd4f434282d237caec721db5c8cfa346f338b8ac7585340468c7a53e685633`)
- Verified `stateRoot`: `sha256-2ccc207150228d5e359507b3358c1ba75d4a3095d42be34c64ce4f61fdd55d25`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tikv-distributed-raft-kv-storage-operations-pack/build.mjs
node examples/tikv-distributed-raft-kv-storage-operations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
