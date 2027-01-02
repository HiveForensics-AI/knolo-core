# AWS EventBridge Pipes Filtering, Schema Registry Contracts & Archive Replay Knowledge Pack

Event-driven AWS architecture patterns for EventBridge event-bus routing, Pipes filter cost savings, per-target DLQs, and event archive/replay safety.

## Included Skills
- `eventbridge-rules-filtering-and-dlq` - Content-Based Pattern Filtering, Per-Target DLQs & Bounded Retry Policies
- `eventbridge-pipes-ordering-and-enrichment` - EventBridge Pipes Batching, FIFO/Stream Ordering & Lightweight Enrichment
- `eventbridge-archive-replay-and-idempotency` - Event Archives, Safe Replays with replay-name Guards & API Destination Rate Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 71329c65cb118579bf4789fabc2adfc079891474d581a1d49661898286100095`)
- Verified `stateRoot`: `sha256-c8d2f4e27cb843611728b93d384016ee536be65c0bc44a30ceaa681aa9b9ad59`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-eventbridge-pipes-dlq-schema-pack/build.mjs
node examples/aws-eventbridge-pipes-dlq-schema-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
