---
name: merge-queue-batching-and-bisect
description: Prevent broken main branches using merge queues with batch bisection and deterministic affected-target graphs.
---
# Speculative Merge Queues, Path Filtering & Flaky Test Quarantine

## Main-Branch Integrity
- Route all PRs through a merge queue that tests the real speculative merge commit against `main` so semantically conflicting PRs cannot break trunk simultaneously.
- Compute affected targets from the exact dependency graph (Bazel/Nx/Turborepo) with a safe fallback to full suite runs when root lockfiles, toolchain configs, or CI workflows change.
- Quarantine statistically flaky tests automatically into non-blocking tracks with mandatory owner tickets and 7-day SLA so developers never normalize blind CI retries.
