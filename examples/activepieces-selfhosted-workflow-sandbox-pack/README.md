# Activepieces Self-Hosted Workflow Automation, Isolated V8/Sandbox Workers & Queue Scaling Knowledge Pack

Original Apache-2.0 engineering runbook covering Activepieces AP_EXECUTION_MODE sandboxing, BullMQ/Redis queue workers, AP_ENCRYPTION_KEY escrow, and webhook resilience.

## Included Skills
- `sandboxed-execution-and-worker-isolation` - Sandboxed Code-Step Execution & App/Worker Role Separation
- `encryption-key-and-piece-version-pinning` - Immutable Encryption Key Escrow & Piece Version Pinning
- `webhook-idempotency-and-execution-retention` - Execution-Log Retention Bounds & Idempotent Webhook Flows

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d0a0ac87dbe428315d65dfa3cafd1bb2c38a301d329382c2b6b1efd8e9aadd68`)
- Verified `stateRoot`: `sha256-2deae4fa112f0be1e72ffe22775bcdf23b0ea57f791d7defe59d5961ccc436f4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/activepieces-selfhosted-workflow-sandbox-pack/build.mjs
node examples/activepieces-selfhosted-workflow-sandbox-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
