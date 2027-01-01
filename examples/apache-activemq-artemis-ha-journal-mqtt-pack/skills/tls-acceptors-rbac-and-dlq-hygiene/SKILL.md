---
name: tls-acceptors-rbac-and-dlq-hygiene
description: Lock down AMQP/MQTT/CORE/STOMP acceptors and prevent unbounded dead-letter growth.
---
# TLS Acceptors, Address RBAC & DLQ/Expiry Hygiene

## Operational Guidance
- Enforce sslEnabled=true with TLSv1.3/1.2 on external acceptors, disable guest access, and scope security-settings per address prefix.
- Attach explicit dead-letter-address, expiry-address, and max-delivery-attempts rules with alerts on DLQ depth so poison messages are surfaced promptly.
