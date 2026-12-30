---
name: domain-isolation-and-deck-observability
description: Separate Flyte development, staging, and production domains with distinct Kubernetes ResourceQuotas and IAM roles.
---
# Multi-Domain Resource Quotas & IAM Execution Isolation

## Operational Guidance
- Enforce separate Kubernetes namespaces, ResourceQuotas, and cloud IAM execution roles across Flyte development, staging, and production domains so exploratory notebook runs cannot consume production GPU reservations or write to prod buckets.
- Set explicit task requests, limits, and timeout durations on every @task decorator and configure FlytePropeller max-parallelism to prevent runaway map_task fanouts from exhausting cluster API server quotas.
