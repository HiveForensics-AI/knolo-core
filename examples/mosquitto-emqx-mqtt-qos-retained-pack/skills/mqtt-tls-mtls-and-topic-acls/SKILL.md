---
name: mqtt-tls-mtls-and-topic-acls
description: Prevent lateral IoT compromise on Mosquitto/EMQX brokers using unique per-device mTLS client certs and %c/%u topic ACL isolation.
---
# IoT Broker Authentication & Topic Isolation

## Security Guardrails
- Disable `allow_anonymous` and issue unique per-device X.509 mTLS certificates (mapping CN to `clientid`/`username`) rather than sharing a single fleet password.
- Enforce strict per-device topic ACL patterns (`pattern readwrite devices/%c/#`) so a compromised sensor cannot subscribe to `#` or publish commands to sibling devices.
- Apply per-IP connection rate limits and `max_packet_size` caps to protect brokers from reconnect storms after fleet power outages.
