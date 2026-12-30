# HiveMQ MQTT 5 Cluster Mesh, Persistent Session Queues & Extension Isolation Knowledge Pack

Original Apache-2.0 engineering runbook covering HiveMQ MQTT 5 shared subscriptions, persistent session expiry caps, cluster discovery, and JVM/extension safety.

## Included Skills
- `mqtt5-session-expiry-and-queue-bounds` - MQTT 5 Session Expiry Caps & Offline Queue Protection
- `shared-subscriptions-and-cluster-discovery` - MQTT 5 Shared Subscriptions & Split-Brain-Safe Cluster Discovery
- `extension-authz-and-tls-offload` - Non-Blocking Extension Authz & Device mTLS Enforcement

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b8fea3e46f066efb63fc2f7dc9d5448a39cc2e0ab2a991cd437f2e13aef8d812`)
- Verified `stateRoot`: `sha256-66b50d399337ad53564dae2b6c0e5f2913f4f63f97294d8e017a590f8fa1de9f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hivemq-mqtt5-cluster-extensions-pack/build.mjs
node examples/hivemq-mqtt5-cluster-extensions-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
