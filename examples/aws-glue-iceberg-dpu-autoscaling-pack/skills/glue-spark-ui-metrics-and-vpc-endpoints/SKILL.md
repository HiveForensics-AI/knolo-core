---
name: glue-spark-ui-metrics-and-vpc-endpoints
description: Monitor and secure AWS Glue jobs using continuous CloudWatch logs, S3 Spark UI history, Lake Formation fine-grained grants, and private S3 VPC endpoints.
---
# Observability & Security

## Operations
- Enable `--enable-continuous-cloudwatch-log=true`, `--enable-metrics=true`, and `--enable-spark-ui=true` (writing event logs to S3) so driver OOMs, data skew, and straggler tasks are immediately diagnosable.
- Govern multi-team Glue Data Catalog access with **AWS Lake Formation** (tag-based TBAC and column/row filters) rather than broad IAM `glue:*` policies.
- Attach an S3 Gateway Endpoint to Glue VPC subnets so reading/writing S3 from private-VPC JDBC jobs never pays NAT Gateway data processing fees.
