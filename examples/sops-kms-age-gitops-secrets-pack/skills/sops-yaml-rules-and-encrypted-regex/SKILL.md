---
name: sops-yaml-rules-and-encrypted-regex
description: Author declarative .sops.yaml creation_rules scoping KMS/age keys by path and encrypting only secret values.
---
# Declarative .sops.yaml Path Rules & Diff-Friendly Value Encryption

## Operational Guidance
- Define path_regex rules in .sops.yaml separating dev, staging, and prod directories onto distinct KMS/age keys, and set encrypted_regex: '^(data|stringData)$' for Kubernetes YAML so metadata, kind, and namespace remain human-diffable in Git PRs.
- Configure key_groups combining a cloud KMS key (for CI/Flux workload identity) with an offline age recovery key so a regional KMS outage never locks operators out of emergency secret edits.
