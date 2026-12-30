---
name: dependency-blocks-and-mock-outputs
description: Wire cross-stack Terragrunt dependency blocks with safe mock_outputs_allowed_terraform_commands for clean plans.
---
# Typed Cross-Stack Dependencies & Plan-Safe Mock Outputs

## Operational Guidance
- Pass VPC IDs, subnet lists, and KMS ARNs across stacks via explicit Terragrunt dependency blocks paired with realistic mock_outputs restricted to mock_outputs_allowed_terraform_commands = ["validate", "plan"].
- Keep dependency graphs acyclic and shallow (network -> data/security -> compute/apps) and validate the full DAG in CI with terragrunt graph-dependencies before merging structural refactors.
