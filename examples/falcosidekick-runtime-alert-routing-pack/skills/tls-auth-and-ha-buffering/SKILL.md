---
name: tls-auth-and-ha-buffering
description: Secure the Falco-to-Falcosidekick HTTP link with mTLS and deploy redundant replicas behind a Kubernetes Service.
---
# mTLS Alert Transport & Redundant Delivery Resilience

## Operational Guidance
- Run at least two Falcosidekick replicas behind an internal ClusterIP Service with mutual TLS (mutualtlsenabled=true) between Falco DaemonSets and Falcosidekick so spoofed cluster pods cannot inject fake security alerts.
- Monitor falcosidekick_inputs and falcosidekick_outputs Prometheus counters (filtering status=rejected) to detect broken webhook tokens, Slack rate limits, or SIEM sink outages immediately.
