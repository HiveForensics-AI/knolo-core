---
name: canary-splits-and-edge-plugin-guardrails
description: Combine APISIX traffic-split, limit-count/limit-req, and openid-connect plugins with Redis cluster state.
---
# Progressive Traffic-Split Canaries & Distributed Edge Plugins

## Operational Guidance
- Use APISIX ApisixRoute weighted backends or the traffic-split plugin with header/cookie match rules to verify canary releases incrementally before shifting 100% of production traffic.
- Back limit-count rate limiting with Redis Cluster/Sentinel and configure explicit fail-open vs fail-closed policy (allow_degradation) per route based on whether availability or strict quota enforcement takes priority.
