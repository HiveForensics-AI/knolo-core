---
name: signed-pipelines-and-queue-boundaries
description: Ensure deployment agents only execute verified pipeline steps.
---
# Cryptographically Signed Pipeline Uploads & Least-Privilege Queues

## Operational Guidance
- Enable Buildkite agent pipeline signing (signing-jwks-file) with verification-failure-behavior=block so agents reject tampered dynamic pipeline uploads.
- Isolate untrusted PR build queues from release/deploy queues with separate IAM instance profiles and VPC security groups.
