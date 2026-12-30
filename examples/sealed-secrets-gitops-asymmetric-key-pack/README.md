# Bitnami Sealed Secrets GitOps Asymmetric Encryption, Scope Hardening & Key Rotation Knowledge Pack

Original Apache-2.0 engineering runbook covering Sealed Secrets strict/namespace/cluster scopes, 30-day sealing-key rotation, offline controller-key backups, and kubeseal CI.

## Included Skills
- `strict-scope-and-offline-cert-sealing` - Strict Encryption Scope & Offline Public-Cert Sealing
- `key-rotation-and-master-key-escrow` - Automated 30-Day Key Rotation & Disaster-Recovery Key Escrow
- `rbac-isolation-and-unsealed-secret-hygiene` - Controller RBAC Isolation & Plaintext Secret Commit Gates

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8029527aca6584e2d80bfff563207ab17df79dacc6d02dcc106edc2183c24fac`)
- Verified `stateRoot`: `sha256-a2845c0a01ca12510b883614e749827756fd70a5b1ff845c2c577eadf8aeafc6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sealed-secrets-gitops-asymmetric-key-pack/build.mjs
node examples/sealed-secrets-gitops-asymmetric-key-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
