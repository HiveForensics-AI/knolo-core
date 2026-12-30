# Terragrunt DRY OpenTofu/Terraform Orchestration, Dependency Outputs & Run-All Blast-Radius Guardrails Knowledge Pack

Original Apache-2.0 engineering runbook covering Terragrunt root-inherited remote state, typed mock_outputs dependencies, strict run-all exclusions, and provider caching.

## Included Skills
- `root-remote-state-and-version-pinning` - DRY Remote State Generation & Pinned Module Tags
- `dependency-blocks-and-mock-outputs` - Typed Cross-Stack Dependencies & Plan-Safe Mock Outputs
- `run-all-blast-radius-and-provider-cache` - Blast-Radius Guardrails on run-all & Provider Cache Speedups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ff2eed6cfc46b83e506c17b51ef6e2f867158e79748904ccabe805e42f31bc36`)
- Verified `stateRoot`: `sha256-910d5756e91db632cddff68ecb4c3b257f270dd99564d4518b4ec3edc617e90e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/terragrunt-dry-iac-dependency-dag-pack/build.mjs
node examples/terragrunt-dry-iac-dependency-dag-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
