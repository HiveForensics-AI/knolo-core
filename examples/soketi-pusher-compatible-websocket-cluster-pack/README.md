# Soketi High-Performance Pusher-Compatible WebSocket Server, Redis Adapter Scaling & Webhook Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering Soketi uWebSockets.js multi-node Redis scaling, private/presence channel auth, rate-limit ceilings, and Prometheus metrics.

## Included Skills
- `redis-adapter-and-stateless-pod-scaling` - Multi-Node Redis Adapter Scaling & Clean WebSocket Draining
- `private-presence-auth-and-payload-limits` - Strict Private/Presence Channel Auth & Payload Size Guardrails
- `prometheus-metrics-and-webhook-batching` - Built-In Prometheus Telemetry & Batched Webhook Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3d08292b8708ebb030b46ed222140cac882fcfbb1427cee36cdd6af43775eb00`)
- Verified `stateRoot`: `sha256-8aa62e5bb0b5ddf029f6a9639244fb174a4cb4ce0e68961f5fbac8c93bfae180`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/soketi-pusher-compatible-websocket-cluster-pack/build.mjs
node examples/soketi-pusher-compatible-websocket-cluster-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
