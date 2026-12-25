# Ansible Idempotent Roles, Check-Mode Safety, Vault Encryption & Serial Rollouts Knowledge Pack

Configuration management practices for idempotent Ansible playbooks, check/diff verification, Vault secret hygiene, and safe rolling deployments.

## Included Skills
- `ansible-idempotency-and-check-mode` - Strict Idempotency, Native Modules Over shell & Check/Diff Verification
- `ansible-vault-and-no-log-hygiene` - Ansible Vault Encryption, no_log Secret Redaction & Collection Pinning
- `ansible-serial-rollouts-and-handlers` - Serial Rolling Batches, max_fail_percentage & Atomic Config Validation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5bd9f43ef9ea1918585d3ca6916abf352d86f4bd3883a1636776a9a05ad85ed7`)
- Verified `stateRoot`: `sha256-f1d46bec01876852465a7ee256b0126b4482ad84a3a8cbed08760884499b3a3b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ansible-idempotent-playbooks-vault-pack/build.mjs
node examples/ansible-idempotent-playbooks-vault-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
