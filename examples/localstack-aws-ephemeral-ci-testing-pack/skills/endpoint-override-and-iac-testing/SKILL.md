---
name: endpoint-override-and-iac-testing
description: Wire AWS_ENDPOINT_URL cleanly into SDK v2/v3 and OpenTofu without leaking local overrides into prod.
---
# Clean AWS_ENDPOINT_URL Wiring & IaC Integration Tests

## Operational Guidance
- Configure standard AWS_ENDPOINT_URL and dummy static credentials exclusively through test/CI environment variables while keeping production SDK clients using default IAM/IRSA credential chains with zero conditional test branches.
- Run OpenTofu/Terraform plans and applies against LocalStack in PR pipelines to validate SQS-to-SNS subscriptions, S3 event notifications, and DynamoDB GSIs before deploying to real AWS staging.
