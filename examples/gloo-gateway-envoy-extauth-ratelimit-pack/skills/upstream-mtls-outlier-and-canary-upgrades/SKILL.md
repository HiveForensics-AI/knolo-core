---
name: upstream-mtls-outlier-and-canary-upgrades
description: Configure Gloo Upstream outlier detection, upstream TLS verification, and canary control-plane upgrades.
---
# Upstream Outlier Detection, TLS Verification & Safe Upgrades

## Operational Guidance
- Attach outlierDetection (consecutive5xx, baseEjectionTime, maxEjectionPercent) and verified sslConfig CA bundles on critical Gloo Upstreams so degraded pods eject automatically while keeping end-to-end TLS intact.
- Monitor gloo_solo_io_xds_nack_total, Envoy upstream 5xx counters, and active xDS connection counts continuously during control-plane and Envoy image rollouts.
