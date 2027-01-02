---
name: confluent-cloud-rbac-service-accounts-and-privatelink
description: Secure Confluent Cloud clusters using dedicated Service Accounts, PrivateLink networking, OAuth/OIDC identity pools, and Terraform IaC.
---
# Security, Networking & IaC

## Security Hygiene
- Provision one dedicated **Service Account** (or **OAuth/OIDC Identity Pool** federated with AWS/GCP/Entra) per microservice with narrow topic/group RBAC (`DeveloperRead` / `DeveloperWrite` scoped to exact prefixes)—never share one `CloudClusterAdmin` API key across services.
- Connect production VPCs over **AWS PrivateLink / GCP Private Service Connect / Azure Private Link** to eliminate public internet exposure and cut cross-network egress costs.
- Manage Environments, Clusters, Topics, Service Accounts, and RBAC bindings declaratively via the official `confluentinc/confluent` Terraform provider.
