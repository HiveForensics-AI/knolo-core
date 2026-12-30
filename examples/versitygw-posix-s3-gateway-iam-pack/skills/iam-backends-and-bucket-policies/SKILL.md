---
name: iam-backends-and-bucket-policies
description: Back VersityGW multi-tenant accounts with Vault or internal IAM service and strict least-privilege bucket policies.
---
# Multi-Tenant IAM Backends & Least-Privilege S3 Bucket Policies

## Operational Guidance
- Keep VersityGW root credentials exclusively for administrative bucket and IAM provisioning, and issue per-application access keys via the VersityGW IAM admin API backed by encrypted storage or HashiCorp Vault/OpenBao.
- Enforce explicit bucket policies denying insecure non-TLS transport (aws:SecureTransport=false) and restricting cross-tenant s3:ListBucket and s3:GetObject prefixes.
