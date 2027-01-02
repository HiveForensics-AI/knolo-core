# Node.js Event Loop Hygiene, Stream Backpressure & AbortSignal Knowledge Pack

Apache-2.0 Node.js production engineering pack for event-loop lag budgets, stream.pipeline backpressure, AbortSignal timeouts, and heap/FD leak audits.

## Included Skills
- `nodejs-stream-pipeline-backpressure` - Node.js StreamPipelineBackpressure, Async Iterators & Error Cleanup
- `nodejs-event-loop-worker-threads` - Node.js Event Loop Lag Budgets, Worker Threads & ReDoS Prevention
- `nodejs-abortsignal-fetch-shutdown` - Node.js AbortSignal Timeouts, Undici Pool Hygiene & Graceful Draining

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0be36ade4dc10d939ebc7cd3db1974caa44b812cbef694412d7a67c42a0a66de`)
- Verified `stateRoot`: `sha256-b4df9a7a9d42d1382cce446e97e9aa8ec4ef9b379755c864272c3d626a678948`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nodejs-event-loop-streams-backpressure-pack/build.mjs
node examples/nodejs-event-loop-streams-backpressure-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
