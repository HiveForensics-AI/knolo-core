---
name: ruby-timeouts-and-gc-compaction
description: Protect Ruby web workers from hung sockets and slow-loris clients with explicit I/O timeouts, reverse-proxy buffering, and pre-fork GC compaction.
---
# Timeout Discipline & Pre-Fork Compaction

## Production Resilience
- Never wrap network calls in Ruby's `Timeout.timeout` (which injects asynchronous exceptions mid-ensure block and corrupts connection pools); always set explicit native `open_timeout` / `read_timeout` / `write_timeout` on HTTP, Redis, and PostgreSQL clients.
- Run `GC.compact` once in `before_fork` after preloading to improve Copy-on-Write page density across Puma workers.
- Always place NGINX/Envoy/ALB with request/response buffering in front of Puma so slow mobile clients never tie up Puma worker threads.
