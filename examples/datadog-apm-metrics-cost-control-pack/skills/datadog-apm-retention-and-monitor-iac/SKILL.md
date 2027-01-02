---
name: datadog-apm-retention-and-monitor-iac
description: Keep Datadog APM actionable and affordable with 100% error/slow-trace retention filters, Unified Service Tagging (env/service/version), and Terraform monitors.
---
# APM Sampling & Unified Service Tagging

## APM & IaC Standards
- Tag every container/process with **Unified Service Tagging** (`DD_ENV`, `DD_SERVICE`, `DD_VERSION`) so Logs, APM Traces, Continuous Profiler, and Deployment Tracking correlate automatically.
- Configure APM **Retention Filters** explicitly: keep `100%` of error traces (`status:error`) and slow traces (`@duration:>2s`), plus a low deterministic percentage (`1–5%`) of normal baseline requests.
- Manage critical Monitors and SLOs as Terraform code (`datadog_monitor`, `datadog_service_level_objective`) with explicit recovery thresholds (`recovery_window`) and `no_data` handling.
