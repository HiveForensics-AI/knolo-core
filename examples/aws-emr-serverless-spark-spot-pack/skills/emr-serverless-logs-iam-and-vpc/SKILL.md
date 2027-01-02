---
name: emr-serverless-logs-iam-and-vpc
description: Debug EMR Serverless jobs cleanly and stay secure with S3 event-log persistence, per-job IAM execution roles, and S3 Gateway Endpoints.
---
# Observability & Least-Privilege Execution

## Operations & Security
- Always configure `monitoringConfiguration.s3MonitoringConfiguration` so Spark Event Logs and driver/executor stderr persist to S3, enabling post-mortem **Spark History Server** inspection after workers terminate.
- Assign a dedicated least-privilege IAM `executionRoleArn` per job/domain (never a shared wildcard S3/Glue admin role) and tag every `StartJobRun` with `team`, `pipeline`, and `env` for Cost Explorer attribution.
- When attaching EMR Serverless to private VPC subnets (to reach RDS/MSK/Redshift), verify an S3 Gateway Endpoint exists so shuffle/data reads never incur NAT Gateway `$0.045/GB` data charges.
