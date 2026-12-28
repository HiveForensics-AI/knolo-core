# Ansible AWX / AAP Execution Environments, Scoped Credentials & Survey Guardrails Knowledge Pack

Enterprise automation platform engineering for Ansible AWX/AAP immutable Execution Environments, credential RBAC isolation, safe Survey inputs, and workflow approvals.

## Included Skills
- `awx-execution-environments-and-pinning` - Immutable Execution Environments (ansible-builder), Pinned Collections & Private Registry Pulls
- `awx-credential-rbac-and-external-vaults` - External Vault/KMS Credential Plugins, Least-Privilege Team RBAC & No Extra-Vars Secrets
- `awx-workflows-surveys-and-job-slicing` - Validated Survey Dropdowns, Approval Nodes, Check-Mode Templates & Job Slicing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ccad848e5b4aab048d093facb1fd660266beaa066bf451725b2e3aeece1e5e1f`)
- Verified `stateRoot`: `sha256-6e924b41ef7b2f5ace6bcbed80b62e9f4921621ecd0855923afb928caec3af3e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ansible-awx-tower-execution-envs-pack/build.mjs
node examples/ansible-awx-tower-execution-envs-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
