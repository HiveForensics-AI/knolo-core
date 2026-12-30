---
name: modular-dagger-functions-and-local-parity
description: Replace giant CI YAML scripts with versioned Dagger Functions runnable identically on laptops and CI.
---
# Programmable Dagger Functions & Exact Local/CI Parity

## Operational Guidance
- Move complex multi-step build, lint, test, and publish logic out of provider-specific YAML into typed Dagger Functions (Go, TypeScript, or Python) so engineers reproduce failing CI checks locally with a single dagger call.
- Pin dagger.json engine versions and external Daggerverse module commits explicitly so CI pipelines never break from unpinned upstream module updates.
