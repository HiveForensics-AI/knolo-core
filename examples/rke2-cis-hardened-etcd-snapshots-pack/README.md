# RKE2 CIS-Hardened Kubernetes, Embedded Etcd S3 Snapshots & Static Pod Security Knowledge Pack

Original Apache-2.0 engineering runbook covering RKE2 CIS profile hardening, automated S3 etcd snapshots, canal/cilium CNI selection, and air-gapped tarball upgrades.

## Included Skills
- `cis-profile-and-sysctl-hardening` - RKE2 CIS Compliance Profile & Host Kernel Guardrails
- `automated-etcd-s3-snapshots-and-restore` - Scheduled Etcd S3 Snapshots & Verified Cluster-Reset Drills
- `cni-selection-and-airgapped-upgrades` - Declarative HelmChartConfig CNI & Air-Gapped Rolling Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 42e430c8513402ba99769ece423fae631f21e90bbdbe0b01621d6ef294016e38`)
- Verified `stateRoot`: `sha256-0cb204740a0b874039b43edd69943455d263087f80970ca2fc0da9881ed6ce95`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rke2-cis-hardened-etcd-snapshots-pack/build.mjs
node examples/rke2-cis-hardened-etcd-snapshots-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
