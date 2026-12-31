---
name: opentelemetry-deployment-lifecycle-tracing
description: Export Keptn lifecycle traces and DORA deployment metrics to OpenTelemetry and Grafana.
---
# OpenTelemetry Deployment Traces & DORA Metrics Export

## Operational Guidance
- Enable Keptn's OpenTelemetry collector export so every GitOps commit-to-ready rollout emits end-to-end spans covering pre-tasks, pod scheduling, post-tasks, and SLO evaluation verdicts.
- Track Keptn Prometheus metrics (keptn_deployment_duration, keptn_evaluation_status) in Grafana to measure deployment frequency and change failure rate across teams.
