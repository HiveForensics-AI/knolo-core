---
name: vrl-ingestion-pipelines-and-pii-redaction
description: Use OpenObserve VRL functions at ingestion time to normalize fields, drop noise, and redact secrets/PII.
---
# Ingestion-Time VRL Normalization & PII Secret Redaction

## Operational Guidance
- Attach VRL (Vector Remap Language) ingestion functions to high-volume log streams to mask bearer tokens, emails, and credit card patterns before records ever flush into immutable S3 Parquet files.
- Drop chatty health-check and debug events inside VRL pipelines at the ingester edge to cut S3 storage, compaction CPU, and downstream query scan volume.
