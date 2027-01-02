---
name: linux-conntrack-table-sizing
description: Monitoring nf_conntrack_count vs nf_conntrack_max and aligning hashsize to prevent silent packet drops.
---

# Linux ConntrackTableExhaustion Prevention, Hash Buckets & NOTRACK

## Preventing Silent Packet Drops
- Monitor `nf_conntrack_count / nf_conntrack_max` and `dmesg` for `nf_conntrack: table full, dropping packet` (ConntrackTableExhaustion); raise `net.netfilter.nf_conntrack_max` alongside `nf_conntrack_buckets` (`max / 4`) on NAT gateways and Kubernetes nodes.
- Tune `nf_conntrack_tcp_timeout_time_wait` conservatively and use `NOTRACK` raw-table rules only for stateless high-PPS telemetry flows where firewall state tracking is unnecessary.
