# NATS JetStream Clustered Streams, Consumer Ack Policies & Leafnodes Pack

Original Apache-2.0 engineering runbook covering NATS JetStream R3/R5 Raft streams, WorkQueue vs Limits retention, pull consumers, and edge leafnode gateways.

## Included Skills
- `jetstream-raft-streams-and-pull-consumers` - JetStream R3/R5 Stream Sizing & Pull Consumer Backpressure
- `account-isolation-and-leafnode-hubs` - Multi-Tenant Account JWT Isolation & Edge Leafnodes

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 33edb9d08bc51eb477c9f1c9fa712a8077a5c670d6a2452d7880784efa047b4f`)
- Verified `stateRoot`: `sha256-5f6a7ccf7056070ca7a68d33d766a903fe053b9f5b051b81b99c97b4c87da936`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nats-jetstream-raft-stream-limits-leafnodes-pack/build.mjs
node examples/nats-jetstream-raft-stream-limits-leafnodes-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
