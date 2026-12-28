---
name: front-door-origin-groups-and-health-probes
description: Keep multi-region Azure apps fast and resilient by tuning Front Door Origin Group probe intervals, latency sensitivity, and stateless routing.
---
# Origin Groups & Failover Tuning

## Routing & Availability
- Configure Origin Group health probes with lightweight `HEAD` requests against a dedicated fast `/healthz` path, tuning `SampleSize: 4`, `SuccessfulSamplesRequired: 3`, and `AdditionalLatencyInMilliseconds` (`50ms`) so healthy regional backends serve nearest users while unhealthy regions eject within seconds.
- Keep `SessionAffinityState: Disabled` for stateless APIs and SPAs so edge PoPs can fail over individual requests immediately without sticky cookie pinning.
- Configure explicit `originHostHeader` matching each backend's expected TLS SNI/virtual host.
