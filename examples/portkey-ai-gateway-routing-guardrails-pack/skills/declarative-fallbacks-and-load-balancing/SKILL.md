---
name: declarative-fallbacks-and-load-balancing
description: Author Portkey JSON gateway configs with weighted load-balancing, retries, and ordered provider fallbacks.
---
# Declarative Provider Fallbacks & Weighted Load Balancing

## Operational Guidance
- Define versioned Portkey routing configs combining weighted loadbalance targets across regional endpoints with explicit retry.on_status_codes ([429, 500, 502, 503, 504]) and fallback providers for zero-code outage survival.
- Enforce strict request_timeout values per target so a stalled upstream model fails over within SLA seconds instead of holding open caller sockets indefinitely.
