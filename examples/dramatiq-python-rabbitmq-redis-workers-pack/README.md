# Dramatiq Python Distributed Task Queue, RabbitMQ/Redis Brokers, Middleware Retries & Graceful Shutdown Knowledge Pack

Original Apache-2.0 engineering runbook covering Dramatiq RabbitMQ prefetch/ack durability, TimeLimit/Retries/AgeLimit middleware, Prometheus metrics, and memory-leak worker recycling.

## Included Skills
- `broker-ack-durability-and-prefetch-tuning` - Broker Durability, Dead-Letter Queues & Prefetch Sizing
- `middleware-retries-timelimit-and-idempotency` - TimeLimit, Selective Retries & Poison-Pill Protection
- `graceful-sigterm-and-prometheus-observability` - Graceful SIGTERM Draining & Prometheus Worker Telemetry

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d122d4a0207116cb93d028b9ae81f7fb22c54ffdeb514074543dca865fefaa51`)
- Verified `stateRoot`: `sha256-009de95763afe2860e1f51067fe4d231d64ff530abed9622d418dffcee1124a0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dramatiq-python-rabbitmq-redis-workers-pack/build.mjs
node examples/dramatiq-python-rabbitmq-redis-workers-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
