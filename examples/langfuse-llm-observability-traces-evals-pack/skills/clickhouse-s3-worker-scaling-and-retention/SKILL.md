---
name: clickhouse-s3-worker-scaling-and-retention
description: Size Langfuse v3 ClickHouse, Redis BullMQ workers, and S3 event buckets with explicit TTL retention.
---
# Langfuse v3 ClickHouse/Redis Scaling & Trace TTL Hygiene

## Operational Guidance
- Separate Langfuse web pods from langfuse-worker ingestion pods, sizing ClickHouse disk/memory and S3 bucket lifecycle rules together so high-volume agent loops do not fill ClickHouse partitions.
- Monitor BullMQ ingestion queue lag in Redis and apply ClickHouse TTL expressions on observations/traces tables aligned with organizational audit windows.
