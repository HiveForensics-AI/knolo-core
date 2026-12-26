---
name: aerospike-rack-awareness-and-xdr
description: Survive AZ failures and WAN partitions in Aerospike using rack-id placement, strong-consistency roster management, and XDR shipping monitors.
---
# Rack Awareness, Strong Consistency & XDR Shipping

## Resilience Controls
- Assign distinct `rack-id` values per availability zone with `replication-factor 2` or `3` so master and replica partitions never co-locate in the same failure domain.
- For financial or inventory workloads requiring linearizability, enable `strong-consistency true` and update the cluster `roster` explicitly after scaling nodes.
- Track XDR `lag` and `recoveries_pending` per datacenter and cap `max-throughput` so catch-up replays after a WAN cut do not starve foreground client reads.
