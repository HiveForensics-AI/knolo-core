---
name: triggerauthentication-and-zero-plaintext
description: Authenticate KEDA scalers to Kafka, RabbitMQ, SQS, and Redis without plaintext credentials in YAML.
---
# TriggerAuthentication with Workload Identity / Secret Refs

## Operational Guidance
- Use TriggerAuthentication (or ClusterTriggerAuthentication) backed by AWS IRSA, GCP Workload Identity, or Vault rather than embedding connection strings in ScaledObject metadata.
- Avoid attaching both a manual HPA and a KEDA ScaledObject to the same target Deployment simultaneously.
