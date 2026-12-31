---
name: batch-memory-workers-and-index-deferral
description: Tune pgloader workers, concurrency, prefetch rows, and batch size while deferring index/FK creation until post-load.
---
# Worker Concurrency, Batch Sizing & Deferred Index Builds

## Operational Guidance
- Use WITH include drop, create tables, create indexes, reset sequences, workers = 8, concurrency = 2, prefetch rows = 25000, batch size = 10MB so pgloader streams data via PostgreSQL COPY before building indexes and foreign keys in parallel.
- Point pgloader at a read replica (not the live production MySQL primary) during dry runs and final migration extracts to protect online customer traffic.
