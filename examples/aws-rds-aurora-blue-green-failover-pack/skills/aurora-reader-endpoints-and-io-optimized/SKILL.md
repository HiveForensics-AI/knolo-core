---
name: aurora-reader-endpoints-and-io-optimized
description: Prevent hot-reader skew and surprise Aurora I/O bills using custom endpoints, connection rotation, and I/O-Optimized breakeven math.
---
# Reader Routing & Cost Governance

## Scaling & Cost
- Remember the built-in Aurora Reader Endpoint distributes **new connections** via round-robin DNS (not per-query); long-lived connection pools can stick to one reader unless pools enforce `maxLifetime` (e.g. 5–15 min) or use a proxy.
- Isolate heavy BI/analytics traffic onto a dedicated Custom Endpoint backed by a separate reader instance so reporting scans never evict OLTP buffer pool pages.
- Switch to Aurora I/O-Optimized only when storage I/O charges exceed ~25% of total Aurora compute+storage spend.
