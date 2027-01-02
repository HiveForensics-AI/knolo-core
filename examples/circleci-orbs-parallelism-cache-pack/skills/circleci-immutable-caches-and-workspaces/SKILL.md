---
name: circleci-immutable-caches-and-workspaces
description: Keep CircleCI builds deterministic by using checksum-based immutable cache keys and passing build outputs via persist_to_workspace.
---
# Cache Immutability & Workspace Passing

## Artifact Hygiene
- Remember CircleCI caches are **immutable** once written: always include a version prefix and lockfile checksum (`v2-deps-{{ arch }}-{{ checksum "package-lock.json" }}`) in `save_cache` keys, using fallback prefix keys (`v2-deps-{{ arch }}-`) only in `restore_cache`.
- Use `persist_to_workspace` / `attach_workspace` (not caches) to transfer compiled build artifacts strictly between sequential jobs inside the same workflow.
- Right-size `resource_class` (`small`/`medium`/`large`) using CircleCI Insights CPU/RAM graphs instead of over-provisioning every lint job.
