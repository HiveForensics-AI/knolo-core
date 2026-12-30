---
name: s3-checkpoint-compaction-and-recovery
description: Configure Arroyo S3/GCS checkpoint storage, checkpoint intervals, and clean rescale/restart workflows.
---
# Chandy-Lamport Checkpointing, Compaction & Rescaling

## Operational Guidance
- Back Arroyo checkpoint state with durable object storage (S3/GCS/MinIO) and set checkpoint_interval_micros (for example 10-30s) aligned with acceptable replay recovery time without causing excessive small-object S3 PUT overhead.
- Monitor checkpoint duration and backpressure metrics in Arroyo UI/Prometheus; rising checkpoint alignment times indicate a skewed partition key or slow downstream sink bottlenecking barriers.
