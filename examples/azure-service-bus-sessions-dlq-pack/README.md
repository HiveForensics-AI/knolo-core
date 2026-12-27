# Azure Service Bus Message Sessions, Lock Renewal & Dead-Letter Subqueues Knowledge Pack

Enterprise Azure messaging reliability for Service Bus Peek-Lock settlement, FIFO Sessions, MaxAutoLockRenewalDuration, and automated Dead-Letter triage.

## Included Skills
- `service-bus-peek-lock-and-lock-renewal` - Peek-Lock Settlement, LockDuration Alignment & Preventing LockLost Errors
- `service-bus-sessions-and-deduplication` - FIFO Message Sessions, Partitioning Tradeoffs & RequiresDuplicateDetection
- `service-bus-dlq-monitoring-and-managed-id` - Dead-Letter Subqueue Alerting, Explicit DeadLetterReason & Managed Identity Auth

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: aca5c138b49452d2dce75be6d2789c28e9f0acd20124be95ca372c0dc78de5be`)
- Verified `stateRoot`: `sha256-3e6bcc1a050e8466e2ca8fea719af07f4423bcebec7a28d9754b506fa55eeb28`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/azure-service-bus-sessions-dlq-pack/build.mjs
node examples/azure-service-bus-sessions-dlq-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
