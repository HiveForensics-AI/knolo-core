# RavenDB Distributed Document Cluster, Rachis Raft, Auto/Static Indexes & Encrypted Backups Pack

Original Apache-2.0 engineering runbook covering RavenDB 3-node Rachis Raft clusters, X.509 client auth, static Map-Reduce index hygiene, and periodic S3 backups.

## Included Skills
- `rachis-raft-and-x509-security` - 3-Node Rachis Raft Quorum & Mandatory X.509 Security
- `static-indexes-and-fanout-guards` - Static Index Discipline, Auto-Index Pruning & Fanout Limits
- `incremental-backups-and-etl-hygiene` - Periodic Incremental Backups, Revisions & External Replication

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 08244defaf5de8ff3c70d47e3226cbf122767f13e60e82e496718e63a51d8de4`)
- Verified `stateRoot`: `sha256-f28d772488fceb30cb71ddfeb0bc1e8dca32c9b8766259b33158827852054378`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ravendb-raft-cluster-indexes-backups-ops-pack/build.mjs
node examples/ravendb-raft-cluster-indexes-backups-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
