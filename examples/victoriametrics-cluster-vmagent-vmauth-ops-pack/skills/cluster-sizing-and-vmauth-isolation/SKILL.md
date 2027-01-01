---
name: cluster-sizing-and-vmauth-isolation
description: Scale VictoriaMetrics horizontally with strict tenant isolation and predictable query latency.
---
# vmstorage/vminsert/vmselect Sizing & vmauth RBAC

## Operational Guidance
- Set -replicationFactor=2 (or 3) on vminsert with -dedup.minScrapeInterval matching scrape intervals on vmselect/vmstorage, keeping 20%+ free disk space on vmstorage nodes for background merges.
- Place vmauth in front of vminsert/vmselect to enforce per-tenant bearer tokens, IP allowlists, and query concurrency limits.
