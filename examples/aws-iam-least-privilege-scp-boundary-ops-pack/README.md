# AWS IAM Least-Privilege Roles, Organization SCPs, Permission Boundaries & Access Analyzer Pack

Original Apache-2.0 engineering runbook covering AWS Organization SCP guardrails, IAM Permission Boundaries, IMDSv2 enforcement, and Access Analyzer unused-access pruning.

## Included Skills
- `scp-guardrails-and-permission-boundaries` - Organization SCP Guardrails & Delegated Permission Boundaries
- `imdsv2-and-access-analyzer-pruning` - Mandatory IMDSv2 Enforcement & Continuous Unused-Permission Pruning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f5663ef532da9b171c813c9f83d2d91188c69131157419690639e791db977826`)
- Verified `stateRoot`: `sha256-bae52baafae31856857818343bee4daa8599fc2b6953550a6222fe91f92b0fbc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-iam-least-privilege-scp-boundary-ops-pack/build.mjs
node examples/aws-iam-least-privilege-scp-boundary-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
