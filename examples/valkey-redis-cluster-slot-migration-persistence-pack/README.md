# Valkey & Redis Cluster Hash-Slot Migration, AOF Rewrite & Memory Pack

Original Apache-2.0 engineering runbook covering Valkey cluster slot rebalancing, AOF everysec vs RDB fork overhead, eviction policies, and hotkey diagnostics.

## Included Skills
- `cluster-slots-and-aof-fork-headroom` - Hash-Slot Rebalancing & Copy-on-Write Fork Memory Headroom
- `hotkey-detection-and-eviction-policies` - Hotkey Identification & Deterministic Eviction Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 37db5a115359f7e2c6fc96286fb8e83337568d67b365f15ad95e6f9a35a7f669`)
- Verified `stateRoot`: `sha256-6367bafbd0300c3a606757dadaef009a2b24d270dcff0c807981dbf62a0e3e0b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/valkey-redis-cluster-slot-migration-persistence-pack/build.mjs
node examples/valkey-redis-cluster-slot-migration-persistence-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
