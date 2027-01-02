# Scalar (INT8) & Binary Quantization with Oversampling

## Cutting Vector RAM 4x–32x Safely
- Enable `scalar: { type: "int8", quantile: 0.99, always_ram: true }` to shrink float32 vectors 4x while keeping quantized vectors pinned in RAM and full float32 originals on disk (`on_disk: true`).
- Always enable query-time `quantization: { rescore: true, oversampling: 2.0 }` so Qdrant fetches 2x candidates from quantized RAM and re-ranks final `topK` with exact float32 vectors from disk.
- Reserve **Binary Quantization** (32x compression) for high-dimensional (>=1024d) well-centered embeddings and validate recall@10 on a real held-out evaluation set before enabling in production.\n