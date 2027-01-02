# Terraform State Locking, Drift Governance & Safe Refactoring Knowledge Pack

Apache-2.0 IaC reliability pack for Terraform remote state locking, moved/import refactoring blocks, module version pinning, and zero-blast-radius plans.

## Included Skills
- `terraform-state-locking-isolation` - Terraform Remote Backends, Blast-Radius Splitting & StateLockRecovery
- `terraform-moved-import-refactoring` - Terraform Declarative moved/import Blocks & Lifecycle Safeguards
- `terraform-plan-artifacts-drift` - Terraform Saved Plan Artifacts, Provider Pinning & Drift Detection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 145b3824fdea4ea0299f06c53eed5ef87738215c53d861a6f4f4725f84940dd0`)
- Verified `stateRoot`: `sha256-2e40e1d9aea3df3b4fa87dd9d79b53083b9cac15504fd5e5bfc241fa2da7d88d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/terraform-state-locking-drift-pack/build.mjs
node examples/terraform-state-locking-drift-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
