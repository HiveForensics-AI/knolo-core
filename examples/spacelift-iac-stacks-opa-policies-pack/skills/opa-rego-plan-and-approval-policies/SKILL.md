---
name: opa-rego-plan-and-approval-policies
description: Enforce OPA Rego PLAN, APPROVAL, and TRIGGER policies in Spacelift with unit tests before deployment.
---
# OPA Rego Plan Guardrails & Automated Approval Routing

## Operational Guidance
- Attach Spacelift OPA PLAN policies that deny high-risk mutations (public RDS instances, deleted KMS keys, unencrypted S3 buckets) and warn on large blast-radius resource replacements.
- Require multi-reviewer APPROVAL policies whenever a production stack plan modifies IAM roles, VPC peering, or >5 resources, and test every Rego policy with opa test in CI.
