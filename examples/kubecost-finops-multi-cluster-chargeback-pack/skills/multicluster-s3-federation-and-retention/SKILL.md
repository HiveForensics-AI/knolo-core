---
name: multicluster-s3-federation-and-retention
description: Federate multi-cluster Kubecost ETL data cleanly via shared S3/GCS buckets instead of heavy cross-cluster Prometheus queries.
---
# Federated S3/GCS ETL Architecture & Multi-Cluster Scaling

## Operational Guidance
- Use Kubecost Federated ETL (each spoke cluster runs lightweight cost-analyzer pushing compact aggregated Parquet/bincode metrics to a shared S3/GCS bucket read by one central aggregator) to scale across dozens of clusters with minimal RAM.
- Configure Prometheus scrape retention and Kubecost ETL resolution windows carefully so central dashboards load 90-day chargeback trends without OOMing aggregator pods.
