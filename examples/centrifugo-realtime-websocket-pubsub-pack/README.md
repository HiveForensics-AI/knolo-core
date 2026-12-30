# Centrifugo Scalable WebSocket/SSE PubSub, Redis Sharding, History Recovery & JWT Auth Knowledge Pack

Original Apache-2.0 engineering runbook covering Centrifugo stateless edge scaling over sharded Redis/NATS, channel history recovery, connection JWTs, and backpressure limits.

## Included Skills
- `redis-sharding-and-history-recovery` - Sharded Redis PubSub Engine & Bounded Channel History Recovery
- `jwt-connection-and-channel-permissions` - Short-Lived Connection JWTs & Channel Namespace Isolation
- `client-queue-limits-and-graceful-rollouts` - Slow-Consumer Queue Caps & Reconnect-Storm Prevention

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8104ff205d7ac8623d6a77411d176103833b01c88647b807a8fc30ab985e6078`)
- Verified `stateRoot`: `sha256-e6a6e2f210849e41dfab240774e7514eb585c3441b81d8906e8c5605fc38e8e7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/centrifugo-realtime-websocket-pubsub-pack/build.mjs
node examples/centrifugo-realtime-websocket-pubsub-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
