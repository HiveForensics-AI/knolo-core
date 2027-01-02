---
name: sagemaker-endpoint-types-and-autoscaling
description: Match AWS SageMaker endpoint types to latency and traffic patterns while configuring aggressive scale-out and conservative scale-in cooldowns.
---
# AWS SageMaker Inference Architecture & Scaling

## Endpoint Selection & Scaling
- Pick the right `sagemaker` inference option: **Real-Time** (sub-second, steady traffic), **Async Inference** (large payloads up to 1 GB, minutes-long processing, scales to zero when idle), or **Batch Transform** (offline bulk scoring—never pay 24/7 GPU hours for nightly batch jobs).
- Configure Application Auto Scaling on `SageMakerVariantInvocationsPerInstance` (or GPU utilization via custom metric) with fast `ScaleOutCooldown: 60s`, conservative `ScaleInCooldown: 300–600s`, and `MinCapacity >= 2` across 2+ AZs for production HA.
- Load-test every new container/instance type (`ml.g5.xlarge` vs `ml.inf2.xlarge`) with real payload sizes to find the exact invocations-per-instance saturation point before setting target-tracking values.
