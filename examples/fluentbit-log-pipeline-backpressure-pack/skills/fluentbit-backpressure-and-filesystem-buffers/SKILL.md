---
name: fluentbit-backpressure-and-filesystem-buffers
description: Prevent Fluent Bit DaemonSet OOMKills during downstream log outages using storage.type filesystem, Mem_Buf_Limit, and storage.max_chunks_up.
---
# Fluent Bit Backpressure & Filesystem Chunk Buffering

## Memory & Durability Controls
- Always configure `storage.type filesystem` on `tail` inputs together with `storage.max_chunks_up` and `storage.total_limit_size` (e.g. `5G`) so `fluentbit` spills chunks to local disk instead of OOM-killing when Elasticsearch or Loki slows down.
- For memory-only inputs, enforce an explicit `Mem_Buf_Limit` (e.g. `20MB`) and set `Retry_Limit` (e.g. `5` or `no_limits` only with disk cap) so stuck retries never pin RAM indefinitely.
- Persist SQLite tail position state (`DB /var/log/flb_kube.db`, `DB.Sync Normal`) on a hostPath volume so pod restarts resume from exact file offsets without duplicate floods.
