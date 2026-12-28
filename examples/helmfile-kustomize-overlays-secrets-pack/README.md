# Helmfile Declarative Releases, SOPS Secrets & Diff-Before-Apply GitOps Knowledge Pack

Declarative Kubernetes release management for Helmfile version-pinned charts, helm-secrets SOPS encryption, helmfile diff PR gates, and environment layering.

## Included Skills
- `helmfile-pinned-versions-and-environments` - Pinned Chart Versions, helmfile.lock & Clean Base-Plus-Environment Layering
- `helmfile-diff-gates-and-atomic-apply` - PR helmfile diff Gates, --context Protection & --atomic / --cleanup-on-fail
- `helmfile-sops-secrets-and-drift` - SOPS + KMS/Age Encrypted secrets.yaml, Banning Plaintext Secrets & Concurrency Bounds

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 35f4945b1ea4c9f5b49b763398e45418bd6e1c8f7c4635f0129064af55ee3abd`)
- Verified `stateRoot`: `sha256-eb4c3822640cb9a475bab9066206a7b26adce48b2b8ad180dd59a4bcd78578b7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/helmfile-kustomize-overlays-secrets-pack/build.mjs
node examples/helmfile-kustomize-overlays-secrets-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
