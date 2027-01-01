# CNCF External Secrets Operator (ESO), SecretStore RBAC, PushSecret & Refresh Safety Pack

Original Apache-2.0 engineering runbook covering ESO SecretStore vs ClusterSecretStore isolation, refreshInterval rate-limit safety, deletionPolicy, and template rendering.

## Included Skills
- `namespace-secretstore-and-workload-identity` - Namespace SecretStore Isolation & Workload Identity
- `refresh-interval-and-deletion-policy` - API Quota-Safe refreshInterval & deletionPolicy Retain
- `templates-reloader-and-sync-alerts` - ESO Go Templates, Checksum Rollouts & Sync Alerts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 88052c4b387fc49fb6be20d69464da766a664bda735f8fc2ee7760ae98d91386`)
- Verified `stateRoot`: `sha256-70544e3d5e21f6ed7fc57f2baee125e803445f1f69f01d22b07d1f2cf00a5537`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-external-secrets-operator-vault-kms-pack/build.mjs
node examples/kubernetes-external-secrets-operator-vault-kms-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
