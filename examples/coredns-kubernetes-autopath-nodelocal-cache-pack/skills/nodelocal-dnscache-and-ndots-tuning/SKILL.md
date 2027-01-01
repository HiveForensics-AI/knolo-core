---
name: nodelocal-dnscache-and-ndots-tuning
description: Eliminate UDP conntrack table races and cut external DNS queries 4x.
---
# NodeLocal DNSCache Conntrack Bypass & ndots Latency Fix

## Operational Guidance
- Deploy NodeLocal DNSCache (using TCP upstream to CoreDNS and NOTRACK iptables rules) to eliminate Linux kernel UDP conntrack insert races that cause 5-second DNS timeouts.
- Tune pod dnsConfig ndots (e.g., ndots:2) or use trailing dots on external FQDNs to stop pods from firing four wasted cluster-search queries per lookup.
