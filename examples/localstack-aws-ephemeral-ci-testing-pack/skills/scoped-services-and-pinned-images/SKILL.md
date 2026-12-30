---
name: scoped-services-and-pinned-images
description: Pin LocalStack container versions and declare explicit SERVICES lists for fast deterministic CI startup.
---
# Pinned LocalStack Images & Scoped Service Startup

## Operational Guidance
- Pin exact LocalStack image tags (never latest) and restrict SERVICES=s3,sqs,sns,dynamodb,kms,secretsmanager to only the AWS APIs your suite uses so container startup finishes in seconds with predictable RAM.
- Use /etc/localstack/init/ready.d/ bootstrap scripts (or tflocal/OpenTofu modules) to provision buckets, queues, and tables reproducibly on every fresh CI run rather than mutating shared persistent state.
