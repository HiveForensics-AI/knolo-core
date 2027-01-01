---
name: eviction-near-cache-and-tls-security
description: Bound JVM heap growth under hot keys and encrypt member-to-member and client traffic.
---
# Map Eviction, Near-Cache Sizing & mTLS Hardening

## Operational Guidance
- Configure explicit max-size-policy (PER_NODE/USED_HEAP_PERCENTAGE) and TTL/max-idle-seconds on every IMap to prevent unbounded heap OOMs.
- Enable TLS 1.3 for member and client endpoints and monitor Management Center / Prometheus JMX metrics for GC pauses and partition migrations.
