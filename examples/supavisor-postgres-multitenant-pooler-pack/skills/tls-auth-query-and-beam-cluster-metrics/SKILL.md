---
name: tls-auth-query-and-beam-cluster-metrics
description: Enforce SCRAM-SHA-256 + TLS end to end and monitor Supavisor Prometheus pool wait and checkout latency.
---
# End-to-End TLS/SCRAM Hygiene & Pool Queue Observability

## Operational Guidance
- Enforce enforce_ssl=true for both client-to-Supavisor and Supavisor-to-PostgreSQL legs with SCRAM-SHA-256 auth_query verification rather than legacy MD5 password hashes.
- Alert on Supavisor pool checkout wait time (p99), active-to-max pool saturation (>85%), and BEAM node cluster disconnect metrics to catch slow queries starving backend slots before API timeouts cascade.
