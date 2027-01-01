# CNCF Flux CD GitOps Reconciliation, SOPS Encryption, Drift & Image Automation Pack

Original Apache-2.0 engineering runbook covering Flux CD multi-tenancy RBAC, SOPS/age secret decryption, HelmRelease rollback remediation, and OCI artifact sources.

## Included Skills
- `multi-tenant-rbac-and-sops-decryption` - Multi-Tenant ServiceAccount Impersonation & SOPS/Age Secrets
- `oci-artifacts-and-helm-remediation` - Immutable OCI Artifact Sources & HelmRelease Rollback Guards

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ec61445c0caf33136d50dc8fd230aa0505553e1f2a617de15ff9b01d5afdb166`)
- Verified `stateRoot`: `sha256-1bf69d319d3cc7438474cd3c36c355dcbdd44c6ac6c93e4b55a4ed64c4b2d2d9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/fluxcd-gitops-kustomize-helm-drift-ops-pack/build.mjs
node examples/fluxcd-gitops-kustomize-helm-drift-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
