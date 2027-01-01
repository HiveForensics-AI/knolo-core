---
name: grace-mode-and-request-coalescing
description: Shield origin servers from traffic spikes and backend hiccups.
---
# Stale-While-Revalidate Grace Mode & Thundering-Herd Coalescing

## Operational Guidance
- Set beresp.grace to hours (e.g., 6h) in Varnish VCL so expired hot objects serve stale immediately while a single coalesced background fetch refreshes the origin.
- Strip tracking cookies (utm_*, _ga) in vcl_recv and return pass/hit-for-miss (beresp.uncacheable = true) cleanly for personalized responses to avoid request serialization.
