---
name: dispatcher-probing-and-failover-routes
description: Distribute SIP INVITEs across FreeSWITCH/Asterisk media fleets with sub-second failover.
---
# Dispatcher Active Probing & Failure-Route Failover

## Operational Guidance
- Enable dispatcher ds_probing_mode=1 with SIP OPTIONS health checks and handle 503/408 timeouts in failure_route via ds_next_dst() cleanly.
- Use dialog and htable modules to track concurrent calls per trunk and prevent single-tenant channel exhaustion.
