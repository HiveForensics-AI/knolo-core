---
name: refresh-interval-and-deletion-policy
description: Prevent cloud KMS/Secrets Manager throttling and accidental Secret wipes on upstream hiccups.
---
# API Quota-Safe refreshInterval & deletionPolicy Retain

## Operational Guidance
- Set realistic refreshInterval (15m-1h) instead of 10s polling on hundreds of ExternalSecrets to avoid AWS/GCP/Vault API throttling and cost spikes.
- Configure creationPolicy: Owner and deletionPolicy: Retain on critical database secrets so a misconfigured GitOps prune never immediately breaks running pods.
