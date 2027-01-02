# Benthos / Redpanda Connect Bloblang Pipelines, Backpressure & DLQ Knowledge Pack

Original Apache-2.0 engineering runbook covering Benthos/Redpanda Connect Bloblang mappings, end-to-end acks, switch/fallback dead-letter routing, and bounded batching.

## Included Skills
- `bloblang-mapping-and-unit-tests` - Bloblang Declarative Mappings, Error Checks & Built-In Unit Tests
- `end-to-end-acks-and-fallback-dlq` - End-to-End Delivery Acks, Reject Output & Switch/Fallback DLQ Patterns
- `batching-and-rate-limit-resources` - Bounded Batch Policies, HTTP Retries & Shared Rate-Limit Resources

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 97a8bf9ad2421f9bc25b11e1946fc3c056e62a4a1487cff4285d491b0ceede9e`)
- Verified `stateRoot`: `sha256-a42c766f408960fb6593a7ef8cf1a0925efe07a6cb2e6e3e79f61d6d79519124`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/benthos-stream-processors-dlq-pack/build.mjs
node examples/benthos-stream-processors-dlq-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
