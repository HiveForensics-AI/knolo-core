# AWS Lambda SnapStart Cold-Start Tuning, Reserved Concurrency & Idempotent Retries Knowledge Pack

Serverless reliability standards for AWS Lambda SnapStart CRaC hooks, handler idempotency, reserved vs provisioned concurrency, and VPC ENI hygiene.

## Included Skills
- `lambda-snapstart-uniqueness-and-crac-hooks` - SnapStart CRaC beforeCheckpoint/afterRestore Hooks, Ephemeral State & RNG Safety
- `lambda-idempotency-and-partial-batch-failures` - At-Least-Once Idempotency, ReportBatchItemFailures & Async DLQ/Destinations
- `lambda-concurrency-memory-and-client-reuse` - SDK Client Init Outside Handler, Power-Tuning Memory & Reserved Concurrency Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c6ee466d5ac6b237586e3ef10b167e8aea1d3aa262315b1e436347f13ed47e67`)
- Verified `stateRoot`: `sha256-0232100c153e9b18a7c96290157d72c6b3ebda9185d9210a0ceb27a5b9f81f94`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-lambda-snapstart-cold-start-pack/build.mjs
node examples/aws-lambda-snapstart-cold-start-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
