# NSQ Distributed Realtime Messaging, nsqlookupd Discovery, Disk Queue & Backpressure Pack

Original Apache-2.0 engineering runbook covering NSQ decentralized nsqd topology, mem-queue-size disk spillover, RDY backpressure, and TLS/authd hardening.

## Included Skills
- `decentralized-nsqd-and-nsqlookupd-ha` - Decentralized nsqd Topology & Multi-nsqlookupd Discovery
- `mem-queue-size-and-rdy-flow-control` - Disk-Backed Queue Spillover & Consumer RDY Backpressure
- `tls-authd-and-stats-observability` - TLS Required Mode, Auth HTTP Hooks & Depth Alerts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3b0813f77780e908fdbf652239b871b0ded0506163ae91bb11e9e506fb9c2944`)
- Verified `stateRoot`: `sha256-b6b033c602d2e4ce50791d27153f323abf3205283dc067d596463c71a921f918`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nsq-distributed-messaging-nsqlookupd-nsqd-ops-pack/build.mjs
node examples/nsq-distributed-messaging-nsqlookupd-nsqd-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
