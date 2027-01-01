---
name: optimistic-cache-and-rate-limit-guardrails
description: Tune cache_size, optimistic caching, and ratelimit_whitelist for low-latency LAN resolution without amplification risk.
---
# Optimistic DNS Caching & Query Rate Limits

## Operational Guidance
- Enable cache_optimistic with bounded cache_ttl_min/max values so hot records serve instantaneously while refreshing asynchronously in the background.
- Keep ratelimit enabled on non-loopback interfaces and whitelist only trusted internal forwarders via ratelimit_whitelist to prevent DNS reflection abuse.
