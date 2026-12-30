---
name: remote-compute-foreach-and-retry-hygiene
description: Scale Metaflow foreach fanouts safely across @kubernetes/@batch with max-workers, @retry, and @timeout.
---
# Bounded Foreach Fanouts & Step-Level Fault Tolerance

## Operational Guidance
- Pair @kubernetes(cpu=..., memory=..., gpu=...) or @batch with explicit @timeout and @retry(times=2) decorators, and cap concurrency via --max-workers when fanning out large foreach loops so downstream databases or APIs are not overwhelmed.
- Keep self.<artifact> state clean by deleting temporary giant DataFrames before step exit (or storing raw datasets externally as S3 paths) so pickle serialization stays fast across foreach joins.
