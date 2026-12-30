---
name: cache-images-and-built-in-sbom-extraction
description: Use OCI registry --cache-image in ephemeral CI runners and extract CNB-generated SPDX/CycloneDX SBOMs.
---
# Registry Cache Images & Native Buildpack SBOM Export

## Operational Guidance
- Pass --cache-image <registry>/cache/<app> on stateless CI runners so CNB lifecycle restores dependency layers (node_modules, Maven, pip, Go modules) across ephemeral runners without persistent Docker volumes.
- Export native build-time and launch-time SBOMs embedded by Cloud Native Buildpacks (pack sbom download) directly into your vulnerability management pipeline.
