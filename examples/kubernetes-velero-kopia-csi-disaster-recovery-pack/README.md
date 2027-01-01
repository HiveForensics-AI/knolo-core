# CNCF Velero Kubernetes DR, CSI Volume Snapshots, Kopia File Backups & Restore Drills Pack

Original Apache-2.0 engineering runbook covering Velero BackupStorageLocation immutability, CSI vs Kopia FS backups, pre/post hooks, and automated restore drills.

## Included Skills
- `csi-snapshots-vs-kopia-and-hooks` - CSI Volume Snapshots, Kopia FS Backups & Quiesce Hooks
- `bsl-immutability-and-encryption` - Encrypted BackupStorageLocation & Object Lock Immutability
- `scheduled-restore-drills-and-slis` - Automated Staging Restore Drills & Failure Alerts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bf28cddf2e0d40a4bb206292e9652e6a7d6aa89e4ff6ad99af25631a6490dd27`)
- Verified `stateRoot`: `sha256-0074da03806b09bd2bffaec273e4688be738e9b46ed0d112183563b5f1fc3daf`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-velero-kopia-csi-disaster-recovery-pack/build.mjs
node examples/kubernetes-velero-kopia-csi-disaster-recovery-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
