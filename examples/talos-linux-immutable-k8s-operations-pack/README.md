# Talos Linux Immutable Kubernetes Operations, MachineConfig Patching & Safe Upgrades Knowledge Pack

Original Apache-2.0 engineering runbook covering Talos Linux API-only administration, declarative MachineConfig patches, etcd snapshot recovery, and staged control-plane upgrades.

## Included Skills
- `declarative-machineconfig-and-dry-run` - Declarative MachineConfig Patching & Safe Apply Modes
- `staged-talos-and-k8s-upgrades` - Image Factory Schematics & Staged Control-Plane Upgrades
- `etcd-snapshots-and-client-rbac` - Talos API RBAC Separation & Automated etcd Recovery

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3226e42b5749566992310212bb6543b196409bdb9cd902010992d4e18c13d7c6`)
- Verified `stateRoot`: `sha256-a7c007d31022f1900df7ce23ac3ac580a63748515cc0a4ddab3cfd970932014b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/talos-linux-immutable-k8s-operations-pack/build.mjs
node examples/talos-linux-immutable-k8s-operations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
