# Redis Cluster Hash Slots, AOF/RDB Persistence & Failover Safety Knowledge Pack

Apache-2.0 operations pack for Redis Cluster slot migration, appendfsync durability, replica failover fencing, and hotkey/memory-fragmentation mitigation.

## Included Skills
- `redis-cluster-slots-failover` - Redis Cluster HashSlotMigration, Quorum Failover & Split-Brain Guards
- `redis-persistence-aof-rdb` - Redis AOF Everysec, RDB Fork COW & Eviction Policy Safety
- `redis-hotkeys-bigkeys-latency` - Redis Big-Key Unlink, Slowlog & Client Output Buffer Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 70de904d805b937c3bb49b0e83f269427a7494762cfae140d8f2df8a27f76469`)
- Verified `stateRoot`: `sha256-a545bfb16ad8c98a7201d788f4f965539bd32d7c62c5872f3510db26afb1824b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/redis-cluster-slots-failover-pack/build.mjs
node examples/redis-cluster-slots-failover-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
