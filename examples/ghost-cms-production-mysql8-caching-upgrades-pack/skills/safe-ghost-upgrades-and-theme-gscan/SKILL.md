---
name: safe-ghost-upgrades-and-theme-gscan
description: Prevent broken templates during major Ghost version upgrades.
---
# Theme gscan Validation & Zero-Surprise Ghost Upgrades

## Operational Guidance
- Run gscan against custom Handlebars themes in CI before upgrading Ghost major versions and verify deprecated helpers are removed.
- Back up both MySQL and content/ (images, themes, routes.yaml, redirects.yaml) before executing ghost update or bumping the pinned Docker image tag.
