---
name: lateness-annotations-and-bounded-state
description: Attach SQL LATENESS annotations in Feldera to bound incremental DBSP state and garbage-collect old rows.
---
# SQL LATENESS Watermarks & Incremental State Garbage Collection

## Operational Guidance
- Annotate monotonic event-time columns in Feldera CREATE TABLE statements with LATENESS INTERVAL '...' so the DBSP engine automatically prunes expired join and window state instead of growing memory indefinitely.
- Verify incremental query plans and per-operator memory footprints in the Feldera circuit profile before promoting complex multi-way streaming SQL joins to high-throughput Kafka feeds.
