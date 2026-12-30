---
name: prometheus-metrics-and-pricing-accuracy
description: Configure OpenCost cloud-provider pricing APIs, Spot/RI overrides, and required cAdvisor/kube-state-metrics.
---
# OpenCost Pricing Calibration & Required Metric Feeds

## Operational Guidance
- Verify Prometheus scrapes kube-state-metrics, node-exporter/cAdvisor, and opencost-exporter with consistent cluster_id labels so OpenCost allocates CPU, RAM, GPU, PV, and LoadBalancer spend accurately.
- Provide custom pricing JSON or cloud CUR/Billing integration for enterprise discounts, Savings Plans, and Spot instances so team chargeback reports reflect true amortized spend rather than list prices.
