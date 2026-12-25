# Distributed Caching, Stampede Mitigation & Invalidation Consistency Knowledge Pack

Original Apache-2.0 engineering runbook covering cache-aside vs read-through invalidation races, probabilistic early expiration (XFetch), singleflight coalescing, and hot-key protection.

## Included Skills
- `cache-stampede-and-singleflight` - Cache Stampede Prevention: Singleflight, Lease Tokens & XFetch
- `cache-invalidation-and-outbox-races` - Cache-Aside Write Races, Versioned Keys & CDC Invalidation
- `hot-key-sharding-and-l1-bounds` - Hot-Key Local L1 Caches, Key Salting & Memory Eviction Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 99692b5dadc9d6b9e3dde7557e1b718ba95f55a779872b0e0854415ba8e09041`)
- Verified `stateRoot`: `sha256-0763d6618af9914a527cd0f36bc5bf5cb94d9eca44e225337f986732a5c2ef86`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/distributed-caching-stampede-consistency-pack/build.mjs
node examples/distributed-caching-stampede-consistency-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
