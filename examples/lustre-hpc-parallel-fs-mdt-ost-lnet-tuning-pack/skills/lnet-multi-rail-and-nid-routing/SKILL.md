---
name: lnet-multi-rail-and-nid-routing
description: Aggregate multiple InfiniBand/Ethernet NICs cleanly using lnetctl dynamic configuration.
---
# LNet Multi-Rail Configuration & Health Monitoring

## Operational Guidance
- Define LNet networks and peer routes declaratively in /etc/lnet.conf loaded via lnetctl import, avoiding fragile legacy modprobe lnet options.
- Inspect lnetctl net show -v and lnetctl stats show to detect dropped credits or asymmetric multi-rail path degradation.
