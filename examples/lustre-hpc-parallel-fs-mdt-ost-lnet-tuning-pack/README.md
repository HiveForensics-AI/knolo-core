# Lustre HPC Parallel Filesystem, MGS/MDT/OST Pools, LNet Routing & PFL Striping Pack

Original Apache-2.0 engineering runbook covering Lustre Progressive File Layouts (PFL), ZFS/ldiskfs OST backends, LNet multi-rail networking, and lfs/lctl administration.

## Included Skills
- `pfl-progressive-file-layouts-and-dom` - Progressive File Layouts (PFL) & Data-on-MDT (DoM)
- `lnet-multi-rail-and-nid-routing` - LNet Multi-Rail Configuration & Health Monitoring
- `ost-deactivation-and-lfsck-recovery` - Safe OST Drain/Deactivation & Online LFSCK

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 95b1b5bb950fb6424a84a24dc50779bd402814e6ef535dcc8429257cb421efa1`)
- Verified `stateRoot`: `sha256-944246fa0b2ec6861da8491965ba702f38096b9f7851cddc3d7b930953d5e9c1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/lustre-hpc-parallel-fs-mdt-ost-lnet-tuning-pack/build.mjs
node examples/lustre-hpc-parallel-fs-mdt-ost-lnet-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
