# LocalStack Ephemeral AWS Service Emulation, IaC Dry-Run Validation & CI Parity Guardrails Knowledge Pack

Original Apache-2.0 engineering runbook covering LocalStack scoped service startup, Terraform/OpenTofu tflocal pipelines, init hooks, and cloud-parity boundaries.

## Included Skills
- `scoped-services-and-pinned-images` - Pinned LocalStack Images & Scoped Service Startup
- `endpoint-override-and-iac-testing` - Clean AWS_ENDPOINT_URL Wiring & IaC Integration Tests
- `parity-boundaries-and-iam-staging-checks` - Emulation Parity Boundaries & Real-AWS Staging Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: adcda4a998da5e86d6442b6125a4ce4c2cb610e5e0bae24b46300fa97e70764e`)
- Verified `stateRoot`: `sha256-cc4a52ce4e34a96a15b3a1ceb492e9dd6fd0216eca78ea1bcc83f7c90a36bf46`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/localstack-aws-ephemeral-ci-testing-pack/build.mjs
node examples/localstack-aws-ephemeral-ci-testing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
