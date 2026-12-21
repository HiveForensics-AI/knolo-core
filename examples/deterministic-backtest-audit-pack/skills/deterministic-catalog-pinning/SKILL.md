---
name: deterministic-catalog-pinning
description: Make backtest runs byte-reproducible across machines by pinning dataset checksums, generator seeds, and engine commits.
---

# Deterministic Catalog Pinning

A backtest report is not auditable unless a second engineer can reproduce the
exact same order count, fills, equity curve, and drawdown metrics from a clean
checkout.

## Reproducibility Requirements

1. **Pin the engine revision:** record the exact Git commit SHA used to run the
   backtest alongside the CLI invocation command.
2. **Pin the input dataset:** for archived market data, record source, time
   range, acquisition step, and SHA-256 checksums of both instrument metadata
   and bar data files. For synthetic generated data, record the exact generator
   command, bar count, seed, and parameters plus the resulting SHA-256 hashes.
3. **Eliminate hidden nondeterminism:** do not read wall-clock time, random
   UUIDs, or unsorted hash-map iteration order inside strategy logic or fill
   matching. Sort events deterministically by `(timestamp, sequenceId)`.
4. **Verify twice and compare canonical output:** run the identical backtest
   configuration into two separate output directories, strip only wall-clock
   execution metadata (`runStarted`, `runFinished`, `elapsedSeconds`), and
   assert strict deep equality of the remaining `result.json` payload.

## Common Pitfalls

- Accidentally overwriting the previous output directory and comparing a run
  against itself.
- Relying on relative catalog paths without documenting the working directory.
- Leaving generated temporary catalogs or report directories uncommitted in
  the repository working tree after verification.
