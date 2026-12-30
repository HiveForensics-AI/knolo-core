# Semaphore UI Ansible/OpenTofu Automation, Isolated Runners, Vault Passwords & RBAC Audit Knowledge Pack

Original Apache-2.0 engineering runbook covering Semaphore UI remote runners, encrypted Key Store/OIDC auth, PostgreSQL persistence, and immutable Git playbook pinning.

## Included Skills
- `isolated-runners-and-ssh-key-scoping` - Network-Segmented Remote Runners & Scoped SSH/Vault Keys
- `git-pinned-templates-and-check-mode` - Protected Git Playbooks & Mandatory Dry-Run Check Templates
- `postgres-ha-oidc-and-audit-trails` - PostgreSQL Persistence, OIDC SSO & Auditable Run Histories

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8077d1917b10d4a81afa59b2f658fe8af16e3ad48bad64129b7cf2d5b863ceca`)
- Verified `stateRoot`: `sha256-3f3f630f6e7134cfd6c086ebe2a9da40d4c534e770a47e9c26ff95af1eeb3804`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/semaphore-ui-ansible-tofu-runner-ops-pack/build.mjs
node examples/semaphore-ui-ansible-tofu-runner-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
