# Gitea Enterprise-Ready Git Hosting, Act Runner Hardening & Multi-Node HA Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Gitea HA PostgreSQL + Redis + shared storage, act_runner security boundaries, branch protection, and upgrade checklists.

## Included Skills
- `ha-shared-state-and-redis-session-queue` - Multi-Replica Gitea HA Architecture & Shared State Hygiene
- `act-runner-isolation-and-branch-protection` - act_runner Sandbox Hardening & Branch-Protection Governance
- `webhook-allowlists-and-upgrade-safety` - Webhook SSRF Protection & Pre-Upgrade Migration Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 20c39a7762439864e1197c034a4b49c3acd6c31a6cbfa2e0b7366a0b708e85e2`)
- Verified `stateRoot`: `sha256-217795cf73c9a0751c4ea7a0473efa54ec69f0b0dfeb361e6df50d14f12b331a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gitea-actions-package-registry-ha-pack/build.mjs
node examples/gitea-actions-package-registry-ha-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
