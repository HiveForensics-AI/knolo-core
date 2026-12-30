---
name: parity-boundaries-and-iam-staging-checks
description: Recognize LocalStack emulation boundaries (IAM policy enforcement, throttling) and complement with real staging.
---
# Emulation Parity Boundaries & Real-AWS Staging Verification

## Operational Guidance
- Remember that LocalStack Community does not enforce every AWS IAM policy edge case, KMS key policy denial, or VPC endpoint restriction identically to real AWS; always pair LocalStack unit/integration speed with a real AWS staging smoke test.
- Keep LocalStack persistence disabled in CI (PERSISTENCE=0) so every test run starts from a clean slate with zero leftover S3 objects or SQS messages.
