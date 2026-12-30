---
name: git-data-sources-and-golden-config
description: Pin Nautobot Git repositories to release branches for Golden Config Jinja2 templates and Jobs.
---
# Git-Backed Golden Config Templates & Compliance Audits

## Operational Guidance
- Sync Nautobot Jobs, Config Contexts, and Golden Config Jinja2 templates from protected Git branches via SSH/PAT secrets stored in an external SecretsGroup provider (Vault/AWS Secrets Manager) rather than plaintext database fields.
- Run Golden Config compliance checks on scheduled intervals to detect out-of-band CLI edits on switches/routers before executing automated remediation jobs.
