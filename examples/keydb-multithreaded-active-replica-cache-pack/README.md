# KeyDB Multithreaded Redis-Compatible Store, Active-Active Multi-Master Replication, FLASH Storage & Tuning Pack

Original Apache-2.0 engineering runbook covering KeyDB server-threads sizing, active-replica conflict resolution, MVCC/RDB snapshots, and subkey expiration hygiene.

## Included Skills
- `server-threads-sizing-and-cpu-pinning` - KeyDB server-threads Sizing & Lock Contention Hygiene
- `active-replica-conflict-resolution-and-fencing` - Active-Replica Multi-Master Tradeoffs & Split-Brain Safety
- `subkey-ttl-and-maxmemory-eviction-policies` - Subkey Expiration Hygiene & Bounded Memory Eviction

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: df914c21e72399406aad91b92e9bee7ed2d46852fb1fbc4acae4fe90e2768e46`)
- Verified `stateRoot`: `sha256-e6b20f8612979e4f3360410e628e0704ffdef1561ce1a39b7c49ba4dc6ef4292`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/keydb-multithreaded-active-replica-cache-pack/build.mjs
node examples/keydb-multithreaded-active-replica-cache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
