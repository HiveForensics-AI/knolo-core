---
name: rbac-isolation-and-unsealed-secret-hygiene
description: Restrict Sealed Secrets controller namespace RBAC and block plaintext Secret commits in Git via pre-commit.
---
# Controller RBAC Isolation & Plaintext Secret Commit Gates

## Operational Guidance
- Lock read permissions on the controller namespace (kube-system or sealed-secrets) tightly so regular developers cannot read sealed-secrets-key* private keys and decrypt other teams' GitOps manifests.
- Pair Sealed Secrets with pre-commit/CI checks (gitleaks + kubeconform) rejecting any plaintext kind: Secret manifest while validating kind: SealedSecret syntax.
