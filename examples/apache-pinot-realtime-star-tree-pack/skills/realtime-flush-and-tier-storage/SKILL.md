---
name: realtime-flush-and-tier-storage
description: Tune realtime.segment.flush.threshold.segment.size and Broker query timeouts to prevent consuming-segment OOMs.
---
# Consuming Segment Flush Thresholds & Broker Timeout Guardrails

## Segment Commit Stability
- Use auto-tuned `realtime.segment.flush.threshold.segment.size` (e.g. `200M`) paired with `realtime.segment.flush.threshold.time` (`6h`–`12h`) instead of fixed row counts that break when payload widths drift.
- Enforce explicit Broker `timeoutMs` and `maxExecutionThreads` per table tenant so multi-stage joins cannot saturate Server CPU pools.
