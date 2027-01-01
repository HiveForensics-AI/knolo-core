# Rancher Multi-Cluster Management, Fleet GitOps, Downstream Upgrades & Backup Operator Pack

Original Apache-2.0 engineering runbook covering Rancher HA management cluster isolation, rancher-backup-operator snapshots, Fleet multi-cluster bundles, and RBAC.

## Included Skills
- `dedicated-management-cluster-and-backups` - Dedicated Rancher Management Cluster & Backup Operator
- `fleet-gitops-bundle-targeting` - Fleet Multi-Cluster GitOps Bundles & Target Labels
- `project-rbac-and-ace-kubectl-access` - Project-Scoped RBAC & Authorized Cluster Endpoint (ACE)

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5f23913f72e01a9920dc2ceeb1c9504f7c77f74d8d7f7db5b62fcc8af21193ed`)
- Verified `stateRoot`: `sha256-fa2ff1a399a538d64d667681a8f74094952e0a953d2e1dd3c4f39a5b26cab559`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rancher-downstream-cluster-fleet-rbac-ops-pack/build.mjs
node examples/rancher-downstream-cluster-fleet-rbac-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
