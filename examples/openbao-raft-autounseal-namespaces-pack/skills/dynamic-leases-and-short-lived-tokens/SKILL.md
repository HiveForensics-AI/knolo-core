---
name: dynamic-leases-and-short-lived-tokens
description: Prevent lease explosions by bounding token TTLs, batch tokens, and dynamic database credential lifetimes.
---
# Lease Explosion Prevention & Dynamic Secret Hygiene

## Operational Guidance
- Issue non-renewable batch tokens (token_type=batch) for high-throughput short-lived workloads so OpenBao avoids persisting millions of lease entries in Raft storage.
- Monitor vault_expire_num_leases telemetry and cap max_ttl on Kubernetes and JWT auth roles so crashed pods cannot leave orphaned database roles active past minutes.
