---
name: signed-buildcaches-and-oci-mirrors
description: Eliminate multi-hour source compilations on every compute cluster deployment.
---
# GPG-Signed S3/OCI Binary Buildcaches & Air-Gapped Mirrors

## Operational Guidance
- Publish CI-compiled binaries to a Spack buildcache (S3 or OCI container registry) signed with a dedicated GPG signing key verified via spack buildcache keys --install --trust.
- Pre-populate source mirrors via spack mirror create for air-gapped HPC enclaves with zero outbound internet access.
