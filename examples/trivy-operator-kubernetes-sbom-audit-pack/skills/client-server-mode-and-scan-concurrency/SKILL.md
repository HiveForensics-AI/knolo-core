---
name: client-server-mode-and-scan-concurrency
description: Run Trivy Operator in ClientServer mode with bounded concurrent scan jobs to protect cluster CPU and registry quotas.
---
# Trivy Operator ClientServer Mode & Scan Job Throttling

## Operational Guidance
- Deploy trivy-operator in ClientServer mode backed by an internal Trivy server replica so scan Jobs query one centralized vulnerability DB instead of every pod downloading hundreds of megabytes from GitHub Container Registry.
- Bound operator.scanJobsConcurrentLimit (for example 3-5) and set explicit scanJob Pod CPU/memory limits so large cluster rollouts do not spawn storm bursts of simultaneous scan pods.
