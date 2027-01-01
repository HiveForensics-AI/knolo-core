---
name: corefile-cache-loop-and-forward-tuning
description: Prevent forwarding loops and tune CoreDNS cache TTLs and upstream connection pooling.
---
# Corefile Cache, Loop Guard & Forward Policies

## Operational Guidance
- Keep the loop plugin enabled in Corefile so self-referencing /etc/resolv.conf misconfigurations fail fast on startup instead of exhausting CPU.
- Set cache 30 with success/denial capacities sized to cluster pod churn and configure forward . /etc/resolv.conf with max_concurrent and prefer_udp or force_tcp as required.
