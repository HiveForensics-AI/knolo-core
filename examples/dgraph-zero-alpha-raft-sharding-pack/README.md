# Dgraph Distributed Graph Zero/Alpha Raft Groups, Predicate Sharding & GraphQL/DQL Tuning Knowledge Pack

Original Apache-2.0 engineering runbook covering Dgraph Zero/Alpha quorum sizing, BadgerDB memory limits, predicate rebalancing, and incremental binary backups.

## Included Skills
- `zero-alpha-quorum-and-raft-groups` - Dgraph Zero/Alpha Quorum Topology & Raft Group Sizing
- `badger-cache-and-dql-index-hygiene` - Alpha Cache Sizing & Selective Predicate Indexing
- `binary-backups-and-acl-hardening` - Incremental Binary Backups & Admin Endpoint Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0079270c008a5b340f9980b8bf10d7247f0b8589630ced07a326f11672d6c864`)
- Verified `stateRoot`: `sha256-58b2f149a3d697066bfe42bf6ee187ac089f343eab7862bc47929f29803e8b53`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dgraph-zero-alpha-raft-sharding-pack/build.mjs
node examples/dgraph-zero-alpha-raft-sharding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
