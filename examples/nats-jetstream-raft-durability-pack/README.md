# NATS JetStream Raft Quorum, Consumers & Deduplication Knowledge Pack

Apache-2.0 operational reference pack for NATS JetStream stream replication, Raft consensus durability, ack policies, and message deduplication.

## Included Skills
- `nats-jetstream-raft-quorum` - NATS JetStream Raft Quorum & Stream Placement
- `nats-jetstream-ack-dedup` - NATS JetStream Consumer Acks & MsgIdDeduplication
- `nats-jetstream-security-leafnodes` - NATS JetStream Accounts, Leaf Nodes & Mirroring

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: acaaa69cf6086ea23c9a55dbe04bd0fae2bf9979e1189685475c25fde96d750a`)
- Verified `stateRoot`: `sha256-7d3d02d4eb4bfc1c53c953f4593f2bf26ed9f49979a287a1f723eec63d36a1e1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nats-jetstream-raft-durability-pack/build.mjs
node examples/nats-jetstream-raft-durability-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
