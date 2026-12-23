# SecretStore vs ClusterSecretStore Isolation & Workload Identity

## Enforcing SecretStoreScopeGuard
External Secrets Operator (ESO) bridges AWS Secrets Manager, GCP Secret Manager, Azure Key Vault, and HashiCorp Vault into native Kubernetes Secrets.
- Prefer namespace-scoped `SecretStore` resources bound to dedicated IRSA / Workload Identity service accounts over shared `ClusterSecretStore` credentials (`SecretStoreScopeGuard`) so a compromised team namespace cannot read another tenant's secret paths.
- When a `ClusterSecretStore` is unavoidable for platform-wide credentials, restrict access with `spec.conditions` (`namespaceSelector` / `namespaces` allowlists) and enforce prefix-scoped IAM policies (`arn:aws:secretsmanager:*:*:secret:team-a/*`).
- Never store static cloud access keys in Kubernetes Secrets to authenticate ESO itself; rely on short-lived OIDC tokens via projected ServiceAccount volumes.\n