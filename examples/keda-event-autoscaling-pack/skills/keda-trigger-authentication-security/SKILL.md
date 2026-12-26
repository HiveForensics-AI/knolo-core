# KEDA TriggerAuthentication & Least-Privilege Scaler Credentials

## Operational Rules
- Reference external queue or metrics credentials strictly through `TriggerAuthentication` (namespace-scoped) or `ClusterTriggerAuthentication` backed by cloud Pod Identity / IRSA / Workload Identity rather than inline secret values in `ScaledObject` specs.
- Scope scaler IAM roles to read-only queue depth and consumer-group lag APIs (for example `sqs:GetQueueAttributes` only, never `sqs:DeleteMessage`).
- Restrict `ClusterTriggerAuthentication` usage to platform-managed shared brokers and isolate tenant brokers with namespace-local `TriggerAuthentication`.
- Audit KEDA operator logs for credential refresh errors and rate-limit warnings against cloud APIs.

## Verification Checklist
- Inspect all `ScaledObject` manifests in CI to ensure zero plaintext tokens or connection strings appear in trigger metadata.
- Verify scaler IAM policies pass least-privilege read-only audits.\n