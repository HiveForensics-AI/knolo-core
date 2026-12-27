# AWS SQS FIFO MessageGroupId Throughput, Visibility Timeouts & DLQ Redrive Knowledge Pack

Cloud messaging engineering for AWS SQS visibility-timeout alignment, high-throughput FIFO group design, long polling, and safe DLQ redrive workflows.

## Included Skills
- `sqs-visibility-timeout-and-heartbeat` - Visibility Timeout >= 6x Handler Timeout, Heartbeat Extension & Long Polling
- `sqs-fifo-message-group-and-deduplication` - High-Throughput FIFO Partitioning, Fine-Grained MessageGroupId & Deduplication Window
- `sqs-dlq-max-receive-count-and-redrive` - DLQ maxReceiveCount Sizing, CloudWatch Alarming & Controlled StartMessageMoveTask

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 1e6755f4f4ae8d5d3803b3e33bc0f94e1bf89d967e3c9bb23b25a87827cab85f`)
- Verified `stateRoot`: `sha256-ab68a7cd4a24999d24bbef3614c83d30be266eff05ed121f7a86b7938d8430c1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-sqs-fifo-dlq-visibility-pack/build.mjs
node examples/aws-sqs-fifo-dlq-visibility-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
