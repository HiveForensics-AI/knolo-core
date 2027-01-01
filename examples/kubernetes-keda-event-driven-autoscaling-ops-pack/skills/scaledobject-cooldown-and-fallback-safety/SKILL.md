---
name: scaledobject-cooldown-and-fallback-safety
description: Prevent rapid scale-to-zero flapping and keep services alive if a metric backend hiccups.
---
# ScaledObject Cooldown, Stabilization & Fallback Replicas

## Operational Guidance
- Configure cooldownPeriod, pollingInterval, and advanced.horizontalPodAutoscalerConfig.behavior stabilization windows so brief queue dips do not thrash worker pods.
- Always set fallback.failureThreshold and fallback.replicas on production ScaledObjects so a temporary Prometheus/Kafka metric scrape error never scales critical workers to zero.
