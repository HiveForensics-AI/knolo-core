# RabbitMQ Quorum Queues, Publisher Confirms & Dead-Letter Hygiene Knowledge Pack

Apache-2.0 messaging reliability pack for RabbitMQ Raft Quorum Queues, publisher confirms, prefetch QoS backpressure, and dead-letter exchange poison-message handling.

## Included Skills
- `rabbitmq-quorum-queues-raft` - RabbitMQ Quorum Queues, Raft Replication & QuorumQueueDeliveryLimit
- `rabbitmq-confirms-prefetch-qos` - RabbitMQ Publisher Confirms, Manual Acks & Prefetch QoS Bounds
- `rabbitmq-alarms-channels-heartbeats` - RabbitMQ Memory/Disk Alarms, Channel Reuse & Consumer Timeouts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 17d5c2ecc910e3087e055f4adf9466920a351412f183b95af7effafb6ca33629`)
- Verified `stateRoot`: `sha256-2451e7f460f53fad0b801be29f1e158978c80f866ef3c2828348134d2f1d7681`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rabbitmq-quorum-queues-dlx-pack/build.mjs
node examples/rabbitmq-quorum-queues-dlx-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
