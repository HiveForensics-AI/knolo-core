---
name: hnsw-quantization-and-memmap-thresholds
description: Cut vector RAM footprint 4x while preserving high recall.
---
# HNSW Graph Tuning, Scalar Quantization & Mmap Storage

## Operational Guidance
- Enable Qdrant scalar (int8) or binary quantization with always_ram: true and oversampling + rescore enabled on search so quantized vectors stay in RAM while full float32 vectors reside on NVMe mmap.
- Create explicit keyword/integer payload indexes for every filter field (e.g., tenant_id) and enable is_tenant: true so multi-tenant filtered HNSW searches avoid full-graph scans.
