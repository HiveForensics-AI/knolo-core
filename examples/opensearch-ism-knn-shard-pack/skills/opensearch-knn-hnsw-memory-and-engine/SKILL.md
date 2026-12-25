---
name: opensearch-knn-hnsw-memory-and-engine
description: Size off-heap RAM accurately for OpenSearch k-NN HNSW graphs and tune knn.memory.circuit_breaker.limit to prevent native OOMs.
---
# k-NN Vector Index Memory & HNSW Tuning

## Vector Search Safety
- Size native k-NN off-heap memory as `1.1 * (4 * dim + 8 * M) * num_vectors` bytes per replica (or use FP16/PQ/binary quantization with Faiss) and keep `knn.memory.circuit_breaker.limit` at 50% of remaining non-JVM RAM.
- Pin JVM heap to 50% of node RAM (capped <= 31 GB to preserve compressed OOPs), leaving the other 50% for Lucene page cache and k-NN native graphs.
- Combine pre-filtering (`efficient_filter`) with `ef_search` tuning so filtered vector queries do not return empty results or blow P99 latency.
