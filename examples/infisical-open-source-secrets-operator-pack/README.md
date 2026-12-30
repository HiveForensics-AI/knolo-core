# Infisical Open-Source Secrets Platform, Machine Identities, Kubernetes Operator & Dynamic Rotation Knowledge Pack

Original Apache-2.0 engineering runbook covering Infisical Universal/OIDC Machine Identities, InfisicalSecret Kubernetes Operator syncing, secret versioning, and audit logs.

## Included Skills
- `machine-identities-and-oidc-auth` - Infisical Machine Identities & Short-Lived OIDC Auth
- `kubernetes-operator-sync-and-reloads` - InfisicalSecret Kubernetes Operator Sync & Safe Rollouts
- `secret-approval-workflows-and-audit-logs` - Production Secret Approvals, Versioning & SIEM Audit Streams

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4c4bd31751e32f39449fb208734736492589213cbd522dd41901bd48a33aebe4`)
- Verified `stateRoot`: `sha256-ab096b78ae518dda00c980fd26b5b598eb50e47c647a4334392b283ac9272642`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/infisical-open-source-secrets-operator-pack/build.mjs
node examples/infisical-open-source-secrets-operator-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
