# CNCF Oxia Scalable Metadata & Coordination Store, Sharded Raft Replication, Ephemeral Sessions & Fencing Pack

Original Apache-2.0 engineering runbook covering Oxia coordinator/server topology, sharded Raft metadata scaling, session heartbeats, and sequence/version fencing for distributed systems.

## Included Skills
- `sharded-raft-namespaces-and-coordinator-ha` - Sharded Raft Namespace Sizing & Coordinator Availability
- `ephemeral-sessions-and-optimistic-version-fencing` - Ephemeral Session Leases & ExpectedVersionId Fencing
- `wal-storage-retention-and-prometheus-slo` - PebbleDB/WAL Disk Sizing & Shard Health Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ddb015e6c8b0a3ca95f5f82d5036ec06da1ee8f08ad0dbf44ef9d1d9068366c5`)
- Verified `stateRoot`: `sha256-58046f94bb0d43e4cc47832fe54e6071837af8cbed15870ca8a29583cedc972e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/oxia-cncf-scalable-metadata-coordination-pack/build.mjs
node examples/oxia-cncf-scalable-metadata-coordination-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
