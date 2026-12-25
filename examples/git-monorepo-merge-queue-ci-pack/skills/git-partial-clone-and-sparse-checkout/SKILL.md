---
name: git-partial-clone-and-sparse-checkout
description: Keep large Git monorepos fast with blobless clones, cone-mode sparse checkout, and fsmonitor.
---
# Git Partial Clone, Sparse Checkout & Commit-Graph Maintenance

## Fast Developer & CI Checkouts
- Clone large monorepo repositories with `git clone --filter=blob:none` and enable `git sparse-checkout set --cone <paths>` so developers and targeted CI jobs fetch only required trees.
- Enable `core.fsmonitor=true`, `core.untrackedCache=true`, and background `git maintenance start` (`commit-graph`, `multi-pack-index`) to keep `git status` under 100 ms.
