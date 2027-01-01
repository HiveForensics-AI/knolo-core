# Hazelcast Distributed In-Memory Data Grid, CP Subsystem Raft, Eviction & WAN Sync Pack

Original Apache-2.0 engineering runbook covering Hazelcast partition backup counts, CP Subsystem Raft sizing, near-cache invalidation, and split-brain merge policies.

## Included Skills
- `partition-backups-and-split-brain-protection` - Partition Backup Counts & Split-Brain Protection
- `cp-subsystem-raft-and-lock-hygiene` - CP Subsystem Raft Quorum & FencedLock Discipline
- `eviction-near-cache-and-tls-security` - Map Eviction, Near-Cache Sizing & mTLS Hardening

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3e56d738db628630911b44f6708d9e51ce6292775ff4375c7ff67e84d7e62bf7`)
- Verified `stateRoot`: `sha256-0e89530d1559b127525a351d9163a3ba6798d278f191d91b8d4b985637913464`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hazelcast-distributed-imdg-cp-subsystem-wan-pack/build.mjs
node examples/hazelcast-distributed-imdg-cp-subsystem-wan-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
