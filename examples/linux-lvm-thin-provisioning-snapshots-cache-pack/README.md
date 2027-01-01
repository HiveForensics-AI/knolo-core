# Linux LVM2 Thin Provisioning, Metadata Sizing, Snapshots, lvconvert Cache & DR Pack

Original Apache-2.0 engineering runbook covering LVM2 thin-pool metadata guardrails, autoextend thresholds, snapshot retention hygiene, and vgcfgbackup recovery.

## Included Skills
- `thin-pool-metadata-and-autoextend-safety` - Thin-Pool Metadata Sizing & dmeventd Autoextend
- `thin-snapshots-and-fstrim-reclamation` - Thin Snapshots, Discard Passthrough & fstrim
- `vgcfgbackup-and-lvm-devices-filter` - Metadata Backups (vgcfgbackup) & Devices File Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 601ba92f536ea55d231e1fa64f9b49ad3b3a67e86aad8c1208d39f3b41a5218f`)
- Verified `stateRoot`: `sha256-f7f538d84a3e79fc2682f658d1127dd8ff0d33ec1f92f2a89bac84f6e905642a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/linux-lvm-thin-provisioning-snapshots-cache-pack/build.mjs
node examples/linux-lvm-thin-provisioning-snapshots-cache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
