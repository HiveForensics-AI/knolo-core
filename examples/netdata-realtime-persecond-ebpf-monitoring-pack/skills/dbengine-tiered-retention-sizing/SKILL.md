---
name: dbengine-tiered-retention-sizing
description: Size Netdata dbengine Tier 0 (1s), Tier 1 (1m), and Tier 2 (1h) disk/page-cache budgets explicitly.
---
# dbengine Three-Tier Retention & Page-Cache Sizing

## Operational Guidance
- Configure explicit dbengine tier sizes (storage tiers = 3, multihost disk space MB per tier) on Netdata Parents so 1-second resolution covers recent days while 1-minute and 1-hour rollups preserve a full year of capacity trends.
- Pin page cache and extent cache budgets well within container RAM limits so burst queries across hundreds of children never OOM the Parent process.
