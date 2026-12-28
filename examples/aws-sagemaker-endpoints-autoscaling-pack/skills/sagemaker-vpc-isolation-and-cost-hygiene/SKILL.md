---
name: sagemaker-vpc-isolation-and-cost-hygiene
description: Control AWS SageMaker security and GPU spend with VPC-only isolation, idle notebook auto-shutdown, and Inference Components / Multi-Model Endpoints.
---
# Cost Governance & Network Isolation

## FinOps & Security
- Consolidate dozens of small models onto **Inference Components** or **Multi-Model Endpoints (MME)** on shared GPU instances rather than dedicating a separate `ml.g5` instance per tenant or small model.
- Enforce **Lifecycle Configurations** automatically shutting down idle SageMaker Studio apps/notebooks after 1–2 hours of inactivity, and alert on any unattached GPU endpoints with zero invocations over 7 days.
- Enable `EnableNetworkIsolation` / VPC subnets with S3/ECR/SageMaker VPC Interface Endpoints and least-privilege execution roles.
