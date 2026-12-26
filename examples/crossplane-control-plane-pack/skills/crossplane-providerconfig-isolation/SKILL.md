# Crossplane Multi-Tenant ProviderConfig & Credential Isolation

## Operational Rules
- Use workload identity (IRSA / GKE Workload Identity / Azure Managed Identity) with short-lived tokens per ProviderConfig rather than static long-lived IAM keys stored in Kubernetes Secrets.
- Bind each tenant namespace to a dedicated `ProviderConfig` via policy admission rules (Kyverno/OPA) so Claims in one environment cannot provision resources in another cloud account.
- Isolate high-blast-radius providers into separate DeploymentRuntimeConfigs with bounded CPU/memory limits and scoped RBAC.
- Audit provider pod logs for HTTP 429 throttling and tune `--max-reconcile-rate` per cloud API quota.

## Verification Checklist
- Verify every Claim references an approved environment-specific `ProviderConfig`.
- Confirm static cloud credentials are absent from cluster Secrets.\n