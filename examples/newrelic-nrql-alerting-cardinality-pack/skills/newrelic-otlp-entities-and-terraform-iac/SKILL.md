---
name: newrelic-otlp-entities-and-terraform-iac
description: Unify OpenTelemetry services cleanly in New Relic with canonical resource attributes, multi-location Synthetics, and Terraform-managed policies.
---
# OTLP Entity Correlation & IaC

## Architecture
- Emit canonical OpenTelemetry resource attributes (`service.name`, `deployment.environment`, `service.version`, `host.id`, `k8s.cluster.name`) when shipping OTLP directly to New Relic so Entity Explorer, Golden Signals, and distributed traces link seamlessly.
- Pair APM backend alerts with external **Synthetic Monitors** (API/Scripted Browser) from >=2 geographic locations to catch DNS/CDN/TLS failures that never reach application pods.
- Version Alert Policies, NRQL Conditions, Workflows, and SLOs (`newrelic_service_level`) in Terraform.
