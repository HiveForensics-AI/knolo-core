---
name: cross-az-egress-and-nat-savings
description: Eliminate avoidable cross-AZ traffic, NAT Gateway processing fees, and high-cardinality telemetry bills.
---
# Cross-AZ Data Transfer, VPC Endpoints & Observability Spend Caps

## Network & Telemetry Cost Hygiene
- Enable topology-aware routing (AZ-local service endpoints, Kafka rack-aware consumer fetch) and deploy S3/DynamoDB Gateway VPC Endpoints so internal traffic bypasses per-GB NAT Gateway fees.
- Audit log and metric ingestion volume monthly; drop debug logs in production, enforce metric label cardinality budgets, and set automated cloud budget anomaly alerts at 20% daily variance.
