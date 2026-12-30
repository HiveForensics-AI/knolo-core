---
name: mtls-user-operator-and-acls
description: Manage least-privilege KafkaUser mTLS certificates, TopicOperator guardrails, and certificate rotation.
---
# Least-Privilege KafkaUser mTLS & Entity Operator Hygiene

## Operational Guidance
- Provision per-service KafkaUser CRDs with explicit simple ACLs scoped to prefix or literal topic names and consumer groups instead of wildcard cluster permissions.
- Monitor strimzi_certificate_expiration_timestamp_ms and verify renewalDaysBeforeExpiry (30d) completes rolling CA refreshes before client truststores expire.
