---
name: execution-environments-and-vault-isolation
description: Eliminate controller dependency drift and scope secret decryption per environment.
---
# Containerized Execution Environments & Vault ID Separation

## Operational Guidance
- Build version-pinned Ansible Execution Environments with ansible-builder so collections and Python dependencies are identical across laptops and AWX controllers.
- Encrypt secrets with environment-scoped --vault-id labels (dev/staging/prod) and enable pipelining + ControlPersist for fast fleet execution.
