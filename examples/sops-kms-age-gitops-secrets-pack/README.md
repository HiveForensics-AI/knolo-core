# CNCF SOPS KMS/age GitOps Secret Encryption, Creation Rules & Key Rotation Knowledge Pack

Original Apache-2.0 engineering runbook covering SOPS .sops.yaml path/key regex rules, KMS + age multi-recipient redundancy, Flux/Argo decryption, and updatekeys rotation.

## Included Skills
- `sops-yaml-rules-and-encrypted-regex` - Declarative .sops.yaml Path Rules & Diff-Friendly Value Encryption
- `key-rotation-and-updatekeys-hygiene` - Recipient Offboarding via updatekeys & Data-Key Rotation
- `flux-argocd-decryption-isolation` - GitOps Controller Decryption & Multi-Tenant Key Scoping

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 046e1273e6fc8f486e6d4822023ddfe5408fd46c3f7eafb46968dade0cdd4642`)
- Verified `stateRoot`: `sha256-861d397e561d49c6e60f950623652d83d5b11f0079cd5af1fdd71a9930851214`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sops-kms-age-gitops-secrets-pack/build.mjs
node examples/sops-kms-age-gitops-secrets-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
