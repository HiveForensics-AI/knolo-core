# Apache CouchDB 3 MVCC Storage, Conflict Resolution, Compaction, Mango Indexes & Replication Pack

Original Apache-2.0 engineering runbook covering CouchDB 3 shard q/n sizing, _replicator continuous sync, smoosh auto-compaction, MVCC conflict pruning, and Mango index hygiene.

## Included Skills
- `shards-q-n-and-smoosh-compaction` - Shard Sizing (q/n) & Smoosh Automatic Compaction
- `mvcc-conflicts-and-mango-index-discipline` - MVCC Conflict Resolution & Mango Index Performance
- `replicator-checkpointing-and-admin-party-lockdown` - Continuous _replicator Hygiene & Auth Hardening

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 534ed935561c1d0e8073049b65c57c055c7bd8e9c48e683a23c9cf5fae55550c`)
- Verified `stateRoot`: `sha256-3c3802d2c5c1eb9a43515134f30a7e407257002e7532ea057650a919ba8c5c6e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-couchdb-mvcc-compaction-couch-replication-pack/build.mjs
node examples/apache-couchdb-mvcc-compaction-couch-replication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
