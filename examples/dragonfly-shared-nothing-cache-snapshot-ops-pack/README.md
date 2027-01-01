# Dragonfly Multi-Threaded Cache, Dash Table Memory & S3 Snapshot Pack

Original Apache-2.0 engineering runbook covering Dragonfly shared-nothing thread pinning, forkless snapshotting, TLS auth, and Redis-protocol migration checks.

## Included Skills
- `shared-nothing-memory-and-forkless-snapshots` - Shared-Nothing Thread Pinning & Forkless Snapshotting
- `replication-and-client-pipeline-tuning` - Primary-Replica Sync & Pipelined Client Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 522cba8b05d1bcf1a179b8d5894fb31865f895e713be715af53f651dcc7867cc`)
- Verified `stateRoot`: `sha256-24fd1d9bc78ea022290ba2898886e42025aa4ab4a907b8d2b663400eaf378c4e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dragonfly-shared-nothing-cache-snapshot-ops-pack/build.mjs
node examples/dragonfly-shared-nothing-cache-snapshot-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
