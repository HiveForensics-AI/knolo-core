# Spack HPC Package Manager, Concrete Environments, Signed Buildcaches & Microarch Specs Pack

Original Apache-2.0 engineering runbook covering Spack spack.lock reproducibility, GPG-signed OCI/S3 binary buildcaches, microarchitecture targeting, and modulefiles.

## Included Skills
- `concrete-environments-and-lockfiles` - Spack Environments (spack.yaml) & spack.lock Pinning
- `signed-buildcaches-and-oci-mirrors` - GPG-Signed S3/OCI Binary Buildcaches & Air-Gapped Mirrors
- `external-system-packages-and-lmod-views` - External MPI/CUDA Declarations & Clean Lmod/Filesystem Views

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7c9ac6954ff6bbe565509d6ecd0a8f9731a6457c59b28bf6d8284a31372958eb`)
- Verified `stateRoot`: `sha256-6ce5738ebb291f1a78740a577990725e467b09027dec04bfd895d45a8c958772`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/spack-hpc-package-manager-environments-buildcache-pack/build.mjs
node examples/spack-hpc-package-manager-environments-buildcache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
