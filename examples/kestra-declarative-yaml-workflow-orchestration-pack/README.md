# Kestra Declarative YAML Orchestration, Plugin Workers, Secret Vaults & Event-Driven Trigger Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Kestra YAML flow versioning, Docker/Kubernetes task runners, concurrency/retry guards, and PostgreSQL/Kafka queue scaling.

## Included Skills
- `git-synced-yaml-flows-and-namespace-isolation` - GitOps Flow Sync, Namespace Isolation & Schema Validation
- `concurrency-limits-retries-and-sla-alerts` - Flow Concurrency Caps, Exponential Backoff & SLA Error Handlers
- `isolated-task-runners-and-storage-retention` - Ephemeral Task Runners & Internal Storage Retention Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: afbf38ac1aa06d547a123887ff41bbf6c810a39e3410b8374c90a6decd4ba692`)
- Verified `stateRoot`: `sha256-9d521ff2b7ab922a9136f4c3eb3851cdff99161aee4dc4a68350e0aa707881d4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kestra-declarative-yaml-workflow-orchestration-pack/build.mjs
node examples/kestra-declarative-yaml-workflow-orchestration-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
