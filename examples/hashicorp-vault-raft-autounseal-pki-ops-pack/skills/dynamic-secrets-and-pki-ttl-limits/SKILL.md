---
name: dynamic-secrets-and-pki-ttl-limits
description: Eliminate static long-lived credentials across workloads.
---
# Dynamic DB Leases & Short-Lived PKI Certificates

## Operational Guidance
- Keep root CA keys offline and mount an intermediate Vault PKI engine issuing short-lived TLS leaf certificates (24h–72h) with allow_bare_domains restricted strictly.
- Enable audit devices (file/syslog) with redundant sinks so Vault never blocks due to a single full audit log filesystem.
