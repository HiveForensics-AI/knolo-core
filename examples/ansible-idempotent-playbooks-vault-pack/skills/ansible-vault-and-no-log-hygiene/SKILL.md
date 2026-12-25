---
name: ansible-vault-and-no-log-hygiene
description: Protect credentials in Ansible repositories using Ansible Vault, task-level no_log, and pinned requirements.yml collections.
---
# Secret Management & Reproducible Collections

## Security Guardrails
- Encrypt all sensitive host/group vars with `ansible-vault` (prefer variable-level `encrypt_string` so diffs remain readable) and never commit vault password files.
- Set `no_log: true` on any task handling passwords, private keys, or API tokens so secrets never appear in CI stdout or callback logs.
- Pin exact collection and role versions in `collections/requirements.yml` and validate every change with `ansible-lint`.
