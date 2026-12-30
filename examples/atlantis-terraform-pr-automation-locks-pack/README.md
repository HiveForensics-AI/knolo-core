# Atlantis Pull-Request Infrastructure Automation, State Locking & Conftest Policy Gates Knowledge Pack

Original Apache-2.0 engineering runbook covering Atlantis repo-level atlantis.yaml workflows, apply_requirements merge gates, Conftest/OPA plan checks, and secret hygiene.

## Included Skills
- `apply-requirements-and-state-locks` - Atlantis Apply Requirements & Pull-Request Lock Hygiene
- `server-side-workflows-and-policy-checks` - Server-Locked Workflows & Mandatory Conftest Policy Checks
- `webhook-secrets-and-ha-persistence` - Webhook HMAC Hardening, Scoped IAM & Lock Persistence

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: adee84ee8bb8fedb870449646e7f0d431a935f2f25a04f0fcc306d5f8d86e8f2`)
- Verified `stateRoot`: `sha256-f5126f13996354fbf44eb5c0ab2bbe591fa7b0f7f9ad132c22e6ee337ec40618`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/atlantis-terraform-pr-automation-locks-pack/build.mjs
node examples/atlantis-terraform-pr-automation-locks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
