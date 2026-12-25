---
name: aws-iam-trust-confused-deputy
description: Stopping cross-account confused-deputy attacks via ConfusedDeputyExternalId, aws:SourceArn, and short STS durations.
---

# AWS IAM Trust Policies, ConfusedDeputyExternalId & Session Tags

## Cross-Account & Service Trust Hardening
- Always enforce ConfusedDeputyExternalId (`sts:ExternalId`) for third-party cross-account role assumptions and `aws:SourceAccount` + `aws:SourceArn` conditions on AWS service principals (`s3.amazonaws.com`, `sns.amazonaws.com`).
- Eliminate long-lived IAM User access keys in favor of short-lived STS role credentials (IRSA / EKS Pod Identity / OIDC) with `MaxSessionDuration` kept to 1 hour.
