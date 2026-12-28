---
name: envoy-gateway-envoyproxy-ha-and-telemetry
description: Operate Envoy Gateway data planes reliably using EnvoyProxy CRD PDBs/HPA, structured JSON access logs, and Programmed/Accepted status alerts.
---
# Data-Plane HA & Observability

## Operations
- Customize the managed data plane via `EnvoyProxy` CRDs: enable HPA, multi-AZ `PodDisruptionBudget`, `externalTrafficPolicy: Local` (where supported), and dedicated resource requests/limits.
- Configure `EnvoyProxy` telemetry to emit structured JSON access logs (including `response_flags`, `upstream_host`, `duration`, `traceparent`) and OTel traces with sensible sampling.
- Alert whenever any `Gateway`, `HTTPRoute`, or `BackendTrafficPolicy` reports `Accepted=False` or `Programmed=False` in `.status.conditions`.
