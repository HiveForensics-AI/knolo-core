# AWS Step Functions Saga Compensation, Task Tokens & Standard vs Express Workflows Knowledge Pack

Serverless workflow orchestration standards for AWS Step Functions Standard vs Express semantics, distributed Saga rollback states, and bounded retries.

## Included Skills
- `stepfunctions-standard-vs-express-semantics` - Standard (Exactly-Once) vs Express (At-Least-Once) & Deterministic Execution Names
- `stepfunctions-saga-catch-and-retry-jitter` - Distributed Saga Compensation Chains, Jittered Retries & Catch Routing
- `stepfunctions-task-tokens-and-map-concurrency` - waitForTaskToken Heartbeats, Distributed Map MaxConcurrency & SDK Direct Integrations

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d3936bb6fbb11aded8a9bb0b4b10a7607affbdcab53d67318cbb90ddf725fdcc`)
- Verified `stateRoot`: `sha256-5e5ba031b57d4e69845a43e465db7493ddc177ab279990e3363f3064f7d35ec7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-step-functions-idempotency-saga-pack/build.mjs
node examples/aws-step-functions-idempotency-saga-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
