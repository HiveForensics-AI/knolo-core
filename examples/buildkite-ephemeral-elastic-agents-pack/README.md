# Buildkite Dynamic Pipelines, Ephemeral Elastic Agents & Signed Steps Knowledge Pack

Original Apache-2.0 engineering runbook covering Buildkite dynamic pipeline uploads, cryptographic step signing, ephemeral auto-scaling agents, and artifact/cache isolation.

## Included Skills
- `signed-pipelines-and-queue-isolation` - Buildkite Cryptographic Step Signing & Trusted vs Untrusted Agent Queues
- `ephemeral-elastic-agents-and-spot` - Ephemeral Single-Job Agents, AWS Elastic Stack & Spot Interruption Retries
- `dynamic-pipelines-and-concurrency-gates` - Dynamic Pipeline Uploads, Concurrency Groups & Block-Step Approvals

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bbc717b0d5e2d01d77116a5bd7386fa0aca297b80d71b3479c574ce4e3e4fd8c`)
- Verified `stateRoot`: `sha256-5a2d67d520fc1a073bae99cd619af010f3d27ef3dbf4b93d3beca3a496fa85d3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/buildkite-ephemeral-elastic-agents-pack/build.mjs
node examples/buildkite-ephemeral-elastic-agents-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
