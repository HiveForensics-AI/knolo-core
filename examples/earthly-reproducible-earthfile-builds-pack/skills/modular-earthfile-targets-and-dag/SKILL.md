---
name: modular-earthfile-targets-and-dag
description: Compose reusable Earthfile targets (+deps, +test, +build, +docker) for identical local and CI execution.
---
# Modular Earthfile Target Graphs & Local/CI Parity

## Operational Guidance
- Split Earthfiles into focused cacheable targets (+deps copying only lockfiles first, +lint, +test, +build, +docker) so source edits never invalidate dependency download layers locally or in CI.
- Pin VERSION 0.8 and exact base image digests in every Earthfile so builds remain reproducible months later regardless of CI runner OS image updates.
