---
name: file-buffer-chunks-and-flush-tuning
description: Prevent log loss during downstream Elasticsearch/S3 outages without exhausting Ruby heap.
---
# File-Backed Buffer Chunks, Flush Intervals & Backpressure

## Operational Guidance
- Use <buffer> @type file with dedicated path per output plugin (never share a buffer path across two outputs), bounding chunk_limit_size, total_limit_size, and overflow_action.
- Set flush_mode interval, flush_thread_count, and retry_max_times with exponential backoff so transient 429/503 responses drain smoothly on recovery.
