---
name: upstream-sync-and-airgapped-mirrors
description: Configure Zot sync extension for on-demand pull-through caching and pinned upstream repository mirroring.
---
# Deterministic Pull-Through Sync & Upstream Mirror Pinning

## Operational Guidance
- Use Zot extensions.sync with onDemand=true and explicit content.prefix allowlists so clusters cache approved upstream base images locally without mirroring entire public registries.
- Enable onlySigned=true on production sync rules when upstream publishers sign artifacts with Cosign or Notation so unsigned tag mutations are rejected at the mirror boundary.
