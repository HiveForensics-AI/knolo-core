---
name: redis-ha-rate-limiting-and-circuit-breakers
description: Configure Tyk Redis Sentinel/Cluster distributed rate limiting and per-API upstream circuit breakers.
---
# Distributed Redis Rate Limiting & Upstream Circuit Breakers

## Operational Guidance
- Back multi-replica Tyk Gateways with HA Redis (Sentinel or Cluster with TLS enabled) and enable enable_redis_rolling_limiter where strict sliding-window enforcement is required across gateway pods.
- Configure Tyk upstream circuit_breaker thresholds (threshold_percent, sample_size, return_to_service_after) and hard proxy timeouts on every slow or flaky third-party upstream.
