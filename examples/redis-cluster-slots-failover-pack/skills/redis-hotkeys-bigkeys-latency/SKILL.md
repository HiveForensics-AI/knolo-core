---
name: redis-hotkeys-bigkeys-latency
description: Avoiding single-threaded Redis stalls with UNLINK, SCAN, client-output-buffer-limit, and hotkey mitigation.
---

# Redis Big-Key Unlink, Slowlog & Client Output Buffer Limits

## Single-Thread Latency Protection
- Never run KEYS * or synchronous DEL on multi-megabyte hashes/sets in production; use SCAN with bounded COUNT and asynchronous UNLINK (with lazyfree-lazy-eviction yes).
- Enforce tight client-output-buffer-limit pubsub and replica bounds so slow subscribers cannot OOM the broker.
