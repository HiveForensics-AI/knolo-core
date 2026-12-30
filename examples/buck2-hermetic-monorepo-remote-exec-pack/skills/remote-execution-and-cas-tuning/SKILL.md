---
name: remote-execution-and-cas-tuning
description: Configure Buck2 Remote Execution (RE) action cache sizing, local-vs-remote fallback, and artifact materialization.
---
# Remote Execution Action Cache & Lazy Artifact Materialization

## Operational Guidance
- Keep Buck2 deferred/lazy materialization enabled for large monorepo CI runs so intermediate object files stay in remote CAS and only final test logs or release binaries download to the runner.
- Monitor buck2 log what-ran and RE cache hit ratios after every toolchain or root config edit so accidental global flag changes do not silently invalidate 100% of monorepo cache entries.
