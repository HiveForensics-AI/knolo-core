---
name: digest-pinned-spdx-cyclonedx-generation
description: Generate reproducible SPDX and CycloneDX SBOMs from immutable OCI image digests using Syft.
---
# Digest-Pinned SBOM Generation & Dual Format Output

## Operational Guidance
- Point Syft at the pushed immutable image digest (syft registry:app@sha256:...) rather than a mutable tag or local working directory so the SBOM matches the exact deployed container layers.
- Emit both CycloneDX JSON (-o cyclonedx-json=sbom.cdx.json) and SPDX JSON (-o spdx-json=sbom.spdx.json) in a single Syft invocation when compliance consumers and vulnerability scanners require different schemas.
