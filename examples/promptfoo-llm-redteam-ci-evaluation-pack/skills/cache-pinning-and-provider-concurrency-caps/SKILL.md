---
name: cache-pinning-and-provider-concurrency-caps
description: Tune Promptfoo --max-concurrency and response caching to keep nightly model matrix benchmarks fast and affordable.
---
# Response Caching & Rate-Limit-Safe Concurrency Caps

## Operational Guidance
- Keep Promptfoo's response cache enabled during prompt iteration (clearing with --no-cache only for nondeterministic temperature sweeps) and pass -j / --max-concurrency matched to provider RPM/TPM quotas.
- Pin exact model snapshot identifiers (e.g., dated model IDs) in providers rather than moving aliases so week-over-week benchmark comparisons stay apples-to-apples.
