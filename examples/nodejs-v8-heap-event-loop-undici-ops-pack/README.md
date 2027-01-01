# Node.js Production V8 Heap Limits, Event-Loop Lag, Undici Pools & Diagnostics Pack

Original Apache-2.0 engineering runbook covering Node.js --max-old-space-size sizing, event-loop delay histograms, Undici connection pooling, and graceful SIGTERM drains.

## Included Skills
- `v8-heap-sizing-and-event-loop-monitoring` - Container-Aligned V8 Heap Caps & Event-Loop Delay Histograms
- `undici-pooling-and-graceful-shutdown` - Undici Keepalive Connection Pools & HTTP KeepAlive Timeout Sync

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 080040be6dc83fd4ba340093c8c3caced35c50631f58d19d4ba68b312581e31e`)
- Verified `stateRoot`: `sha256-a21bf9b0485f4172ac71478e66d789b265c6f2bd6426f6bd6f04199793d1285c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nodejs-v8-heap-event-loop-undici-ops-pack/build.mjs
node examples/nodejs-v8-heap-event-loop-undici-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
