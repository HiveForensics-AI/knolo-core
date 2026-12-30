---
name: canary-weights-and-diagnostics-lockdown
description: Roll out weighted Mapping canaries safely and lock Emissary diagnostics port 8877 strictly internal.
---
# Weighted Mapping Canaries & Diagnostics Endpoint Hardening

## Operational Guidance
- Use matching prefix + host Mappings with explicit weight fields (e.g. 10 -> 50 -> 100) for progressive service rollouts while monitoring Envoy upstream 5xx rates and p99 latency.
- Ensure the Emissary diagnostics console (port 8877) is never exposed through any public Mapping or LoadBalancer port, restricting access strictly to kubectl port-forward or internal admin networks.
