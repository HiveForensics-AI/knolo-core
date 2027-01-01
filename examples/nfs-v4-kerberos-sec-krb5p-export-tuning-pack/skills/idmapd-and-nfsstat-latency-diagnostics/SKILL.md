---
name: idmapd-and-nfsstat-latency-diagnostics
description: Prevent nobody:nobody ownership drift and diagnose RPC retransmit stalls quickly.
---
# idmapd Domain Alignment & nfsstat/nfsiostat Telemetry

## Operational Guidance
- Match Domain = example.com identically in /etc/idmapd.conf across all NFSv4 servers and clients and flush stale mappings with nfsidmap -c when changing directory users.
- Monitor nfsiostat 5 and nfsstat -rc for RTT spikes, RPC retransmissions, and server thread-pool saturation (/proc/net/rpc/nfsd).
