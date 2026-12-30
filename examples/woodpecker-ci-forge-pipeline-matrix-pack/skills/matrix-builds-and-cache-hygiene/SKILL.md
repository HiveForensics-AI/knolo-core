---
name: matrix-builds-and-cache-hygiene
description: Run deterministic Woodpecker matrix builds with pinned digest images and bounded workspace caches.
---
# Deterministic Matrix Builds & Ephemeral Workspace Hygiene

## Operational Guidance
- Pin base step images by exact minor version or digest across Woodpecker matrix dimensions (Go/Node/Rust versions) so upstream floating tag updates never inject flaky build failures.
- Pass checksum-keyed dependency caches (Cargo, Go mod, pnpm store) via S3-backed cache plugins with short TTL pruning so runner disks do not silently fill up.
