---
name: cloud-billing-reconciliation-and-discounts
description: Connect Kubecost to AWS CUR, GCP BigQuery Billing, or Azure Exports for accurate net-amortized spend.
---
# Cloud Billing Reconciliation & Enterprise Discount Calibration

## Operational Guidance
- Integrate Kubecost with real cloud billing exports (AWS CUR via Athena, GCP BigQuery Billing Export, or Azure Export) so enterprise discounts, Savings Plans, Spot pricing, and out-of-cluster RDS/S3 costs reconcile within 1-2% of monthly invoices.
- Verify persistent-volume, NAT gateway, and LoadBalancer tagging rules align with cluster labels so shared cloud network egress and storage costs attribute cleanly to owning teams.
