# Canonical Dqlite Embedded C-Raft SQLite Quorum, Leader Failover & WAL Compaction Knowledge Pack

Original Apache-2.0 engineering runbook covering Dqlite voter/standby/spare role management, Raft election tuning on edge clusters, and deterministic snapshot recovery.

## Included Skills
- `voter-standby-spare-role-topology` - Dqlite Voter, Standby & Spare Role Partitioning
- `raft-disk-fsync-and-election-timeouts` - Low-Latency Raft Segment Storage & Election Stability
- `tls-mutual-auth-and-quorum-recovery` - Peer mTLS Isolation & Verified Quorum-Recovery Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2d7ea6ff704a063cecb14ff48ccdad61539d25523debc95dedb1265298f16879`)
- Verified `stateRoot`: `sha256-8d632e960fa9518bda933690e5164641b2261519367f73238e1779928e772306`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dqlite-embedded-raft-sqlite-ha-pack/build.mjs
node examples/dqlite-embedded-raft-sqlite-ha-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
