---
name: cost-allocation-and-rightsizing
description: Enforce mandatory FinOps allocation tags and right-size over-provisioned compute and storage volumes.
---
# FinOps Cost Allocation Tagging & Compute Rightsizing

## Attribution & Utilization Baselines
- Enforce `service`, `team`, `env`, and `cost_center` tags via IaC policy-as-code (OPA/Kyverno/Terraform Sentinel) so over 95% of cloud spend maps to an accountable owner in FinOps dashboards.
- Compare p95 CPU and memory utilization over 14-30 day windows against requested allocations before rightsizing; reclaim unattached block volumes, stale snapshots, and idle NAT gateways weekly.
- Measure unit economics (cost per 1M API requests, cost per active tenant, cost per TB scanned) alongside raw monthly spend so healthy growth is distinguished from efficiency regressions.
