---
name: external-system-packages-and-lmod-views
description: Reuse vendor-tuned InfiniBand MPI and CUDA drivers safely.
---
# External MPI/CUDA Declarations & Clean Lmod/Filesystem Views

## Operational Guidance
- Declare system-tuned Cray/Mellanox MPI, Slurm, and CUDA drivers as buildable: false externals in packages.yaml rather than letting Spack compile generic network stacks.
- Generate clean Lmod/Tcl modulefiles or unified filesystem views per environment and prune orphaned stages with spack gc.
