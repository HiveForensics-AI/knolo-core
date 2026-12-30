---
name: slo-baselines-and-dependency-maps
description: Calibrate Coroot application availability and latency SLOs using real traffic baselines and dependency graphs.
---
# SLO Baseline Calibration & Service Dependency Triage

## Operational Guidance
- Customize per-service availability (e.g. 99.9%) and latency objective thresholds in Coroot instead of keeping global defaults for every batch worker and interactive gateway.
- Use Coroot auto-discovered service maps during incidents to trace upstream latency directly to the degraded downstream dependency (DNS, Postgres lock wait, Redis eviction, or cross-AZ network retransmits).
