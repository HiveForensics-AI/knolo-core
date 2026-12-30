---
name: airgapped-sync-and-oci-archives
description: Use skopeo sync with versioned YAML manifests for repeatable air-gapped registry mirroring.
---
# Declarative Air-Gapped Sync Manifests & OCI Layout Transfers

## Operational Guidance
- Drive air-gapped promotions from a Git-reviewed skopeo sync YAML file (--src yaml --dest dir, then --src dir --dest docker) so every transferred image digest is auditable and reproducible.
- Pass --scoped and explicit authfiles (--authfile) in CI runners instead of mutating shared ~/.docker/config.json credentials across parallel jobs.
