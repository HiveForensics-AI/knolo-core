---
name: ecs-fargate-iam-task-vs-execution-roles
description: Enforce least privilege on AWS ECS Fargate by separating executionRoleArn from taskRoleArn, injecting Secrets Manager values, and running non-root readonlyRootFilesystem.
---
# ECS IAM Separation & Container Hardening

## Security Controls
- Strictly separate `executionRoleArn` (used by the ECS agent to pull ECR images, write CloudWatch logs, and fetch startup secrets) from `taskRoleArn` (used by application code to access only its own S3 prefix, SQS queue, or DynamoDB table).
- Inject secrets via `secrets` (`valueFrom` Secrets Manager / SSM Parameter Store ARN) rather than plain-text `environment` vars, and never bake credentials into Docker images.
- Set `readonlyRootFilesystem: true` (mounting ephemeral scratch on `/tmp` if needed), drop Linux capabilities, and run as a non-root UID.
