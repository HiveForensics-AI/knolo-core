---
name: terraform-plan-artifacts-drift
description: Applying exact saved .tfplan files, committing .terraform.lock.hcl, and scheduling read-only drift checks.
---

# Terraform Saved Plan Artifacts, Provider Pinning & Drift Detection

## Deterministic CI/CD Execution
- Commit .terraform.lock.hcl and pin exact module/provider versions (avoid floating main branch git refs) so applies remain deterministic.
- Always run terraform apply against the exact reviewed plan artifact (terraform plan -out=tfplan) rather than running an unreviewed auto-approve apply, and run scheduled terraform plan -detailed-exitcode jobs to surface out-of-band console drift.
