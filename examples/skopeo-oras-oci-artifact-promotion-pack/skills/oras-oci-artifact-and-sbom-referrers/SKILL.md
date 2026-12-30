---
name: oras-oci-artifact-and-sbom-referrers
description: Attach SBOMs, Helm charts, and policy bundles to container digests using ORAS OCI 1.1 Referrers.
---
# ORAS OCI 1.1 Artifact Packaging & Referrer Attachments

## Operational Guidance
- Use oras attach --artifact-type application/spdx+json registry/app@sha256:... sbom.spdx.json so supply-chain attestations travel alongside immutable image digests via the OCI Referrers API.
- Fetch attached artifacts deterministically with oras discover and oras pull by digest in deployment pipelines rather than scraping mutable floating tags.
