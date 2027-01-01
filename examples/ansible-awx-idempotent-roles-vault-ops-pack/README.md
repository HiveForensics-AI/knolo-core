# Ansible & AWX Idempotent Playbooks, Molecule Testing & Execution Environments Pack

Original Apache-2.0 engineering runbook covering Ansible execution environments, ansible-lint/Molecule CI, check-mode idempotency, and Vault secret separation.

## Included Skills
- `idempotent-roles-and-molecule-verification` - Idempotent Role Design & Molecule Convergence Tests
- `execution-environments-and-vault-isolation` - Containerized Execution Environments & Vault ID Separation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 096fc27c653da17da22273852a3ab536490129f80772c45ffb0f4ba1d2d39ef2`)
- Verified `stateRoot`: `sha256-c0731c06a438dc25e11a6fe2f3cd2b9793f44ad3aba94f3115b632987405b6c6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ansible-awx-idempotent-roles-vault-ops-pack/build.mjs
node examples/ansible-awx-idempotent-roles-vault-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
