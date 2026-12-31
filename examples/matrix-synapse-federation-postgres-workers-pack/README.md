# Matrix Synapse Federated Homeserver, PostgreSQL Media/State Compression, Worker Sharding & Sliding Sync Pack

Original Apache-2.0 engineering runbook covering Matrix Synapse PostgreSQL tuning, rust-synapse-compress-state, multi-worker Redis replication, and TURN/media retention hygiene.

## Included Skills
- `postgres-c-locale-and-state-group-compression` - PostgreSQL C-Collation & Synapse State-Group Compression
- `worker-sharding-and-redis-replication` - Synapse Multi-Worker Sharding & Redis Replication Streams
- `well-known-delegation-and-turn-security` - Well-Known Delegation, Federation TLS & Coturn Hardening

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0f2b8e462181e1a45691fddb5ce0d29f54983863ff6abd25927aeeaf5686c205`)
- Verified `stateRoot`: `sha256-005031cf489390ec59a76784dc94e8c420c2c0ad4d4c2c31e050a2bce2c6cb04`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/matrix-synapse-federation-postgres-workers-pack/build.mjs
node examples/matrix-synapse-federation-postgres-workers-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
