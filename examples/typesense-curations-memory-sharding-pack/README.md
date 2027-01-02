# Typesense In-Memory RAM Sizing, Raft HA Clusters & Scoped Search API Keys Knowledge Pack

Instant search engine operations for Typesense RAM budgeting (2-3x indexed text), 3-node Raft HA quorums, zero-downtime collection aliases, and scoped client keys.

## Included Skills
- `typesense-memory-sizing-and-schema-fields` - In-Memory RAM Math (2-3x Index), index:false Payload Fields & Selective Facets
- `typesense-aliases-and-raft-ha-quorum` - Zero-Downtime Collection Aliases, 3-Node Raft Quorums & Snapshot Backups
- `typesense-scoped-keys-and-query-tuning` - HMAC Scoped Search Keys for Multi-Tenancy, Curations & Query Cost Controls

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: aaf37249efb2cc6367244885aa0be1632a9de68281f598961460329c5444ffd2`)
- Verified `stateRoot`: `sha256-574f0ad257604e813e65c2e2d048c18fec5bd8b52ea45d4e19a3966faf0268f0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/typesense-curations-memory-sharding-pack/build.mjs
node examples/typesense-curations-memory-sharding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
