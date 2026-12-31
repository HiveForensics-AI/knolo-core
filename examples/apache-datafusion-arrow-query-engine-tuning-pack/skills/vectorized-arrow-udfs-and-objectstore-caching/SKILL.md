---
name: vectorized-arrow-udfs-and-objectstore-caching
description: Author vectorized Arrow ScalarUDF/AggregateUDF implementations and cache Parquet metadata across queries.
---
# Vectorized Arrow UDFs & Parquet Footer Metadata Caching

## Operational Guidance
- Implement custom DataFusion ScalarUDF functions directly over Arrow typed arrays (PrimitiveArray/StringViewArray) rather than row-by-row scalar loops to preserve SIMD throughput.
- Reuse SessionContext and ObjectStore instances with footer metadata caching enabled so repeated S3/GCS queries skip redundant HEAD and tail-range requests.
