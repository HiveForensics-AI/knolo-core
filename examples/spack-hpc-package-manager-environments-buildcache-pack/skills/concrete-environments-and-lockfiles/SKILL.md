---
name: concrete-environments-and-lockfiles
description: Build reproducible scientific software stacks across HPC clusters with versioned lockfiles.
---
# Spack Environments (spack.yaml) & spack.lock Pinning

## Operational Guidance
- Manage team stacks inside named Spack environments with spack.yaml and committed spack.lock files, running spack concretize --reuse to avoid unnecessary rebuilds.
- Pin explicit target microarchitectures (e.g., target=x86_64_v3 or neoverse_v2) so binaries run across all cluster partitions without illegal-instruction crashes.
