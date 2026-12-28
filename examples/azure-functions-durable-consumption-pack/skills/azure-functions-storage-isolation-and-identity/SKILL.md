---
name: azure-functions-storage-isolation-and-identity
description: Prevent host-ID collisions and credential leaks in Azure Functions by dedicating storage accounts per app and switching AzureWebJobsStorage to Managed Identity.
---
# Storage Isolation & Zero-Downtime Deploys

## Security & Deployments
- Give each production Function App its own dedicated `AzureWebJobsStorage` account (sharing one storage account across multiple Function Apps causes silent Host ID collisions and timer lock corruption!) and switch from SAS connection strings to **Identity-based connections** (`AzureWebJobsStorage__blobServiceUri` + Managed Identity RBAC).
- Deploy updates using **Run From Package** (`WEBSITE_RUN_FROM_PACKAGE`) and **Deployment Slots** with swap warmup verification for zero-downtime releases.
- Configure Application Insights adaptive sampling (`samplingSettings`) so high-QPS triggers do not blow Azure Monitor ingest budgets.
