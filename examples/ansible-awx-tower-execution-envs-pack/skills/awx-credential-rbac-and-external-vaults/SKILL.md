---
name: awx-credential-rbac-and-external-vaults
description: Protect SSH keys and cloud tokens in Ansible AWX/AAP by integrating HashiCorp Vault/CyberArk credential plugins and isolating org/team RBAC.
---
# Credential Isolation & External Secret Plugins

## Security Controls
- Avoid storing static long-lived cloud/SSH secrets directly inside AWX PostgreSQL whenever possible—use AWX **External Credential Plugins** (HashiCorp Vault, AWS Secrets Manager, Azure Key Vault) to fetch short-lived secrets dynamically at job launch.
- Enforce least-privilege **Team RBAC**: grant operators `Execute` permission on approved Job Templates (with `Prompt on Launch` locked down for `Limit` / `Extra Variables`) rather than `Admin` rights that let users run arbitrary ad-hoc shell commands across prod.
- Always encrypt AWX `SECRET_KEY` backups securely—losing `SECRET_KEY` makes every encrypted credential in the AWX database unreadable.
