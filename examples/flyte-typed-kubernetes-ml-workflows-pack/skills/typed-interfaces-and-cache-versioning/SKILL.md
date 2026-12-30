---
name: typed-interfaces-and-cache-versioning
description: Use Flyte strongly-typed schemas, cache=True, and deterministic cache_version strings for safe memoization.
---
# Strongly-Typed Contracts & Deterministic Task Memoization

## Operational Guidance
- Enable cache=True with explicit cache_version (or content-hashed cache_serialize=True) on expensive data-prep and feature-engineering tasks so failed downstream training steps resume without recomputing upstream artifacts.
- Pass large datasets between Flyte tasks via FlyteFile / FlyteDirectory / StructuredDataset backed by S3/GCS instead of serializing megabytes directly into protobuf literal payloads.
