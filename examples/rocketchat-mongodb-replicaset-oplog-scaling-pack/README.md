# Rocket.Chat Self-Hosted Messaging, MongoDB Replica Set Oplog, Microservices Mode & S3 GridFS Migration Pack

Original Apache-2.0 engineering runbook covering Rocket.Chat MongoDB wiredTiger replica sets, oplog/change-stream real-time tailing, S3 file uploads, and zero-downtime upgrades.

## Included Skills
- `mongodb-replicaset-and-change-stream-tailing` - MongoDB Replica Set Oplog Sizing & Change-Stream Reliability
- `s3-upload-offload-and-horizontal-ddp-routing` - S3 Attachment Storage & WebSocket Load-Balancer Hygiene
- `sso-rbac-audit-and-push-gateway-security` - SSO Enforcement, Rate-Limiter Tuning & Webhook Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3b1024a3ad569b3f657b9e92071879666f749b1bbcdfb0ce363c09a0a508c43a`)
- Verified `stateRoot`: `sha256-89363fc1fea36d69836c38fdfc40825e11a03480bebdce048568326e18371e5a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rocketchat-mongodb-replicaset-oplog-scaling-pack/build.mjs
node examples/rocketchat-mongodb-replicaset-oplog-scaling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
