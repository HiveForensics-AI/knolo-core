---
name: ci-batch-mode-and-build-cache-extension
description: Speed up multi-module Maven pipelines cleanly in containerized CI.
---
# Batch Mode CI, Parallel Threads & Build Cache Extension

## Operational Guidance
- Run mvn -B -ntp -T 1C verify in CI to disable ANSI progress spam, run in non-interactive batch mode, and parallelize independent modules safely.
- Use Apache Maven Build Cache Extension with remote read-only access on PRs and explicit -Dmaven.repo.local caching keyed by pom.xml hashes.
