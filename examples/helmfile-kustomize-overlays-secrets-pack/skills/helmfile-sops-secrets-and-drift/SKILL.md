---
name: helmfile-sops-secrets-and-drift
description: Manage encrypted Helm values safely with helm-secrets (SOPS + KMS/Age), pre-commit plaintext checks, and bounded helmfile apply concurrency.
---
# Encrypted Values & Secrets Hygiene

## Secret Management
- Encrypt sensitive values files (`secrets.yaml`) with **SOPS** backed by AWS KMS / GCP KMS / Age via `helm-secrets` (`secrets:` block in `helmfile.yaml`), or prefer External Secrets Operator references so raw secrets never live in Git at all.
- Add a pre-commit / CI check verifying every `secrets*.yaml` file contains a valid `sops:` metadata block and zero unencrypted `password`/`token` keys.
- Set `--concurrency 4` on `helmfile apply` for large multi-release stacks to avoid overwhelming the Kubernetes API server.
