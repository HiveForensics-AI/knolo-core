---
name: tls-expiry-and-http-assertions
description: Catch expiring certs, broken redirects, and stale TLS configs from outside the cluster.
---
# TLS Certificate Expiry Guardrails & Deep HTTP Probe Modules

## Operational Guidance
- Define dedicated Blackbox Exporter modules with fail_if_not_ssl: true, valid_status_codes: [200], and preferred_ip_protocol matching your edge dual-stack SLA.
- Alert on probe_ssl_earliest_cert_expiry - time() < 14*86400 (warning) and < 7*86400 (critical) across all external ingress endpoints.
