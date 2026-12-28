---
name: sagemaker-blue-green-canary-and-alarms
description: Deploy new ML models safely on SageMaker using Blue/Green canary traffic shifts backed by CloudWatch 5xx/latency auto-rollback alarms.
---
# Safe Model Rollouts & Rollback Gates

## Release Controls
- Use SageMaker **Blue/Green** deployment guardrails (`CANARY` 10% for 10 min or `LINEAR` steps) wired to CloudWatch `AutoRollbackConfiguration` alarms (`Invocation5XXErrors`, `ModelLatency P99`, `OverheadLatency`) so bad weights roll back automatically.
- Register approved model artifacts in **SageMaker Model Registry** (`ModelApprovalStatus: Approved`) with evaluation metrics and container image `@sha256:` digests rather than deploying mutable S3 `model.tar.gz` overwrites.
- Set `DataCaptureConfig` with bounded sampling (`5–10%`) to S3 encrypted via KMS to power offline data-drift and accuracy audits.
