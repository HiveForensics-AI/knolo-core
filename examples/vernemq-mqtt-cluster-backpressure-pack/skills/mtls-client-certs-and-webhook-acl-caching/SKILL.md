---
name: mtls-client-certs-and-webhook-acl-caching
description: Authenticate MQTT devices with mTLS client certificates and cache publish/subscribe ACL decisions safely.
---
# mTLS Device Identity & Cached Webhook ACLs

## Operational Guidance
- Enable listener.ssl.require_certificate = on with listener.ssl.use_identity_as_username = on so device identities come cryptographically from X.509 CN/SAN fields instead of shared static MQTT passwords.
- When using vmq_webhooks for dynamic topic ACLs, return bounded Cache-Control: max-age=300 headers and restrict topic patterns strictly to devices/<client_id>/# so a compromised device cannot subscribe to # or publish to sibling devices.
