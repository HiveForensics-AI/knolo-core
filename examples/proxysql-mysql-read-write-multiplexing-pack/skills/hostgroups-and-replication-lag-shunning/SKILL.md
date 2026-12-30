---
name: hostgroups-and-replication-lag-shunning
description: Configure ProxySQL mysql_replication_hostgroups, max_replication_lag, and check_type read_only failover.
---
# Hostgroup Failover Detection & Replication-Lag Shunning

## Operational Guidance
- Define mysql_replication_hostgroups with writer_hostgroup=10, reader_hostgroup=20, and check_type=read_only so ProxySQL automatically detects primary promotions and never routes writes to a read-only replica.
- Set max_replication_lag (for example 5 seconds) on reader servers and keep the writer as a low-weight fallback in hostgroup 20 so read traffic drains safely during lag spikes without returning errors.
