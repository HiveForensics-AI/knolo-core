---
name: extension-authz-and-tls-offload
description: Keep HiveMQ security extensions non-blocking with cached authz lookups and mutual TLS device certificates.
---
# Non-Blocking Extension Authz & Device mTLS Enforcement

## Operational Guidance
- Keep HiveMQ Authenticator and Authorizer extension callbacks strictly asynchronous or backed by local TTL caches so slow external IdP/database lookups never stall Netty event-loop threads.
- Authenticate IoT devices via X.509 client certificates (mTLS) mapping certificate CN/SAN to topic-prefix ACLs so a compromised device credential can only publish to its own devices/<deviceId>/# namespace.
