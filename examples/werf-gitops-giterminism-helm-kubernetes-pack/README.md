# werf GitOps Container Building & Helm/Nelm Kubernetes Deployment, Giterminism, Content-Based Tagging & Cleanup Pack

Original Apache-2.0 engineering runbook covering werf content-based image stages, strict giterminism CI reproducibility, kubedog rollout tracking, and OCI registry cleanup.

## Included Skills
- `giterminism-and-content-based-image-tagging` - Strict Giterminism & Content-Addressable Image Stages
- `kubedog-rollout-tracking-and-secret-encryption` - Live Rollout Tracking & Encrypted Git Secrets
- `scheduled-werf-cleanup-and-registry-gc` - Automated werf cleanup & Safe OCI Registry Pruning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9aa6980b04e7b3795fee000edb2de5925e40ebef4572871a06286133c7b81082`)
- Verified `stateRoot`: `sha256-55998d7d0d9c26cacf18f54cfc04ad699f52d7608f5ab56a532300458599a86b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/werf-gitops-giterminism-helm-kubernetes-pack/build.mjs
node examples/werf-gitops-giterminism-helm-kubernetes-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
