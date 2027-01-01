---
name: nodelocal-dnscache-and-conntrack-relief
description: Eliminate kube-proxy UDP conntrack races by deploying NodeLocal DNSCache on cluster nodes.
---
# NodeLocal DNSCache & Conntrack Table Relief

## Operational Guidance
- Route pod DNS queries through NodeLocal DNSCache link-local 169.254.20.10 and upgrade node-to-CoreDNS hops to TCP to eliminate 5-second Linux conntrack race timeouts.
- Audit workloads with default ndots:5 and add trailing dots or explicit dnsConfig ndots:2 on high-QPS external API callers.
