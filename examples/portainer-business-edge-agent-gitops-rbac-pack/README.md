# Portainer Container Management, Edge Agent mTLS, GitOps Stacks, RBAC & Backup Ops Pack

Original Apache-2.0 engineering runbook covering Portainer Agent socket isolation, GitOps Compose stack polling, RBAC team scoping, and automated encrypted backups.

## Included Skills
- `agent-tls-and-docker-socket-isolation` - Portainer Agent mTLS & Remote Docker Socket Isolation
- `gitops-compose-stacks-and-env-secrets` - GitOps Compose Stacks, Webhook Deploys & Secret Hygiene
- `rbac-scoping-and-encrypted-db-backups` - Least-Privilege Team RBAC & Automated BoltDB Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 58754fca398bb9491be3f1ded3d9c3f632de8d3551c085623df54d747ba56316`)
- Verified `stateRoot`: `sha256-024fa28a3ad00a0f1151a0e32a334f6ed94714e2decf39e3cd5acbd3b79d216a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/portainer-business-edge-agent-gitops-rbac-pack/build.mjs
node examples/portainer-business-edge-agent-gitops-rbac-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
