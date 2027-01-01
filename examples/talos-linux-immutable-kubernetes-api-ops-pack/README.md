# Talos Linux Immutable Kubernetes API-Driven Upgrades, Disk Encryption & etcd Pack

Original Apache-2.0 engineering runbook covering Talos Linux SSH-less immutable OS, KMS/TPM2 disk encryption, Image Factory extensions, and talosctl etcd recovery.

## Included Skills
- `immutable-machineconfig-and-disk-encryption` - Declarative MachineConfig & TPM2/KMS State Partition Encryption
- `staged-upgrades-and-etcd-member-recovery` - Staged Control-Plane Upgrades & Clean etcd Member Replacement

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7dd3108eb59a26a003d382ba81af57d2e0af166f2e35e0f1bc3eb11b17609129`)
- Verified `stateRoot`: `sha256-73b96abe77a3cd6c664b636572649756de9cc1c1f1300c7db7dd8064d91417b9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/talos-linux-immutable-kubernetes-api-ops-pack/build.mjs
node examples/talos-linux-immutable-kubernetes-api-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
