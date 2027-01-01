---
name: quotas-bps-and-prometheus-metrics
description: Protect relay bandwidth from abuse and monitor active TURN allocations.
---
# Per-User Allocation Quotas & Prometheus Observability

## Operational Guidance
- Set user-quota, total-quota, max-bps, and stale-nonce=600 in turnserver.conf so a single abusive client cannot exhaust UDP relay ports or egress bandwidth.
- Enable --prometheus on 127.0.0.1:9641 to track active allocations, relayed bytes, and authentication failure rates.
