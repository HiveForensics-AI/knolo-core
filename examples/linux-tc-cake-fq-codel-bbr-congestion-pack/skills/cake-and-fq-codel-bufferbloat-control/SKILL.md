---
name: cake-and-fq-codel-bufferbloat-control
description: Keep interactive SSH/VoIP/RPC latency flat even when bulk transfers saturate WAN uplinks.
---
# CAKE & fq_codel Active Queue Management Against Bufferbloat

## Operational Guidance
- Replace legacy pfifo_fast with fq_codel (or sch_cake with bandwidth set ~5% below ISP ceiling and diffserv4/triple-isolate on WAN edge routers) to eliminate bufferbloat queuing spikes.
- Verify active qdisc drops and ECN marks with tc -s qdisc show dev <iface> under simulated load.
