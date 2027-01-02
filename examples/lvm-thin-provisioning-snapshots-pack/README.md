# Linux LVM Thin Provisioning, Metadata Pool Thresholds & Safe Snapshot Extension Knowledge Pack

Linux storage operations for LVM thin pools, thin_pool_autoextend thresholds, metadata exhaustion recovery, and online filesystem resizing.

## Included Skills
- `lvm-thin-pool-autoextend-and-metadata` - Thin Pool Autoextend Thresholds, Metadata Sizing & Avoiding Read-Only Lockups
- `lvm-thin-snapshots-and-discard` - Thin Snapshots vs Classic COW, fstrim Discard & Chunk-Size Alignment
- `lvm-online-resize-and-backup-metadata` - Atomic lvextend -r Online Resizing, Metadata Backups & Safe PV Removal

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 76fcee669115ab63d1efc38bde9aee3aee5512672d814d1a15563462af15cc11`)
- Verified `stateRoot`: `sha256-3ea4e13e3c5eface905ad9fe2594f8944e959e1e922ca902bc5d544d4746cca0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/lvm-thin-provisioning-snapshots-pack/build.mjs
node examples/lvm-thin-provisioning-snapshots-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
