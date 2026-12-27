# Google Cloud Run Request Concurrency, CPU Boost, Min-Instances & Direct VPC Egress Knowledge Pack

Production Google Cloud Run engineering for container concurrency tuning, CPU allocation models, startup/liveness probes, and Direct VPC egress performance.

## Included Skills
- `cloud-run-concurrency-and-cpu-throttling` - Request Concurrency Tuning, CPU Always-Allocated vs Request-Only & Startup Boost
- `cloud-run-probes-and-graceful-sigterm` - Startup & Liveness Probes, 10-Second SIGTERM Drain & Max-Instances Guardrails
- `cloud-run-direct-vpc-and-iam-invoker` - Direct VPC Egress Over Serverless Connectors, Per-Service IAM & Secret Volumes

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 696626790b0813b071636f0ceca89f8ed184e944dcfde56fd9faffc279706f91`)
- Verified `stateRoot`: `sha256-1cf4a5151cf68e1c195cbd426209947072a169b8645e02006d7ba03f9de53136`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gcp-cloud-run-concurrency-coldstart-pack/build.mjs
node examples/gcp-cloud-run-concurrency-coldstart-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
