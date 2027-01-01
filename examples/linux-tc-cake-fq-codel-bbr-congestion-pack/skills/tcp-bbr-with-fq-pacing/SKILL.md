---
name: tcp-bbr-with-fq-pacing
description: Improve long-haul high-BDP WAN throughput without inducing packet-loss bursts.
---
# TCP BBR Congestion Control Paired with sch_fq Pacing

## Operational Guidance
- Set net.core.default_qdisc=fq alongside net.ipv4.tcp_congestion_control=bbr in /etc/sysctl.d/99-net.conf because BBR relies on sch_fq packet pacing.
- Raise net.ipv4.tcp_rmem and tcp_wmem ceilings proportionally to link bandwidth-delay product while monitoring TCP retransmit ratios.
