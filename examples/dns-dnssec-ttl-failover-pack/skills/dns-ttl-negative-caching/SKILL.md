---
name: dns-ttl-negative-caching
description: Planning DNS migration TTL reductions, keeping SOA MINIMUM low for NXDOMAIN caching, and setting ndots/attempts cleanly.
---

# DNS TTL Cutover Windows, SOA Negative Caching & Resolver Retries

## Cutover & Resolver Hygiene
- Lower record TTLs (e.g., from 3600s to 60s) at least `old_TTL + safety_margin` before a planned IP cutover; lowering TTL at cutover time does not flush existing caches.
- Keep the SOA `MINIMUM` field (RFC 2308 negative caching TTL) modest (60s-300s) so an accidental temporary NXDOMAIN does not poison recursive resolvers for hours.
- In Kubernetes pods, use trailing dots or `ndots: 2` to avoid 4x-5x search-path DNS amplification on external FQDNs.
