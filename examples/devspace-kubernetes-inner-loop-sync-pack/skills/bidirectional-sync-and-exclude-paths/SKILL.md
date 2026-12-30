---
name: bidirectional-sync-and-exclude-paths
description: Configure DevSpace file sync excludePaths and uploadExcludePaths so node_modules and .git never thrash pods.
---
# Fast DevSpace File Sync & Exclude-Path Hygiene

## Operational Guidance
- Exclude .git, node_modules, target/, and build caches in devspace.yaml sync.excludePaths and uploadExcludePaths so local file watchers sync only source edits into Kubernetes dev containers in milliseconds.
- Pair file sync with deterministic hot-reload commands (air, watchexec, tsx watch) and explicit reverse/forward port mappings rather than rebuilding full container images on every keystroke.
