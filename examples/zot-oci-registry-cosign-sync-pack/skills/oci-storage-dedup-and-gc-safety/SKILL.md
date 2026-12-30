---
name: oci-storage-dedup-and-gc-safety
description: Enable Zot content-addressable blob deduplication, retention policies, and safe garbage collection windows.
---
# Zot OCI Blob Deduplication & Safe Garbage Collection

## Operational Guidance
- Enable storage.dedupe=true and storage.gc=true with a non-zero gcDelay (24h) so in-flight multi-layer image pushes are never swept while unreferenced manifests are still being uploaded.
- Define per-repository retention.policies (keepTags, deleteReferrers=false) so Cosign signatures and SBOM referrers stay attached to retained release digests.
