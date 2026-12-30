---
name: ebpf-sdk-profile-ingestion-limits
description: Configure Pyroscope distributor ingestion rates, sample scrape intervals, and label cardinality caps.
---
# Pyroscope Ingestion Rate Caps & Label Cardinality Guardrails

## Operational Guidance
- Keep continuous eBPF CPU sampling at 19 Hz (prime frequency) rather than 100 Hz to avoid lockstep aliasing with periodic timers while keeping host CPU overhead below 1%.
- Bound max_nodes_per_profile and ingestion_rate_mb per tenant in limits and drop high-cardinality pod UID or request ID labels before ingestion so the ingester symbol table does not OOM.
