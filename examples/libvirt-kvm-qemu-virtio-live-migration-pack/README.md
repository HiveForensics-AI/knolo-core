# Linux KVM/QEMU & libvirt Virtualization, VirtIO Performance, Live Migration & Snapshots Pack

Original Apache-2.0 engineering runbook covering KVM/QEMU VirtIO-SCSI/vhost-net tuning, NUMA/CPU pinning, libvirt mTLS live migration, and qcow2/raw backup hygiene.

## Included Skills
- `virtio-scsi-cpu-pinning-and-hugepages` - VirtIO-SCSI, CPU Host-Passthrough & HugePages Tuning
- `tls-live-migration-and-shared-storage` - Encrypted libvirt Live Migration & Storage Consistency
- `incremental-dirty-bitmap-backups` - QEMU Dirty-Bitmap Incremental Backups & Guest Agent

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c0fcd0dc220a0c282588316892813cb91a50c7caa21cc33efbbbc15fab76e984`)
- Verified `stateRoot`: `sha256-8bc411fe80f697a9e9fec3f2b844d669d8951d1bf24c367c219b1c836c8d4ce5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/libvirt-kvm-qemu-virtio-live-migration-pack/build.mjs
node examples/libvirt-kvm-qemu-virtio-live-migration-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
