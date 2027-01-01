# BeeGFS Parallel HPC Filesystem, Metadata/Storage Striping, RDMA Tuning & Quota Ops Pack

Original Apache-2.0 engineering runbook covering BeeGFS mgmtd/meta/storage topology, directory stripe tuning, InfiniBand RDMA buffers, and beegfs-ctl health diagnostics.

## Included Skills
- `stripe-pattern-and-metadata-placement` - Directory Stripe Patterns & Metadata NVMe Placement
- `rdma-network-buffers-and-connauth` - InfiniBand/RoCE RDMA Tuning & connAuthFile Security
- `beegfs-ctl-health-and-fsck-discipline` - beegfs-ctl Diagnostics, Quotas & Offline Consistency

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 923548b909e69c4df40a0366b3834b84e807de68719397228b4a0e036d5d340b`)
- Verified `stateRoot`: `sha256-7483319d772c66b844a747c7ae8754f6f3acc870e866851f932970426c76329a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/beegfs-parallel-filesystem-metadata-striping-pack/build.mjs
node examples/beegfs-parallel-filesystem-metadata-striping-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
