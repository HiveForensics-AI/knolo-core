# RabbitMQ Quorum Queues, Streams, Memory Alarms & Shovel Federation Pack

Original Apache-2.0 engineering runbook covering RabbitMQ Raft quorum queues, consumer prefetch tuning, delivery-limit poison handling, and blue-green upgrades.

## Included Skills
- `quorum-queues-and-poison-message-limits` - Quorum Queue Replication & Poison-Message Dead-Lettering
- `memory-watermark-and-zero-downtime-drain` - Memory High Watermark Alarms & Maintenance Mode Drains

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6ecc63d59c54ff5b4c8af2a956f5fd40118fac66665325909d74ac127dcd8084`)
- Verified `stateRoot`: `sha256-30e90c8038291254f43e5ded8de28aa422106c160df3eb317891d35388f63bc7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rabbitmq-quorum-queues-streams-shovel-ops-pack/build.mjs
node examples/rabbitmq-quorum-queues-streams-shovel-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
