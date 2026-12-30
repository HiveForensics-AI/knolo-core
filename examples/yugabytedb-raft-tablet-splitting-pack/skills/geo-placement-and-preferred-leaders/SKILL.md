---
name: geo-placement-and-preferred-leaders
description: Configure YugabyteDB RF3 placement blocks, preferred Raft leader zones, and follower reads.
---
# Multi-Zone Placement Policy & Preferred Raft Leader Locality

## Operational Guidance
- Pin modify_placement_info across three availability zones with set_preferred_zones aligned to primary application compute so single-row YSQL writes avoid extra cross-AZ leader hops.
- Use yb_read_from_followers=on only on read-only transactions that tolerate bounded staleness (yb_follower_read_staleness_ms=30000) to offload regional read latency.
