# Milvus HNSW, IVF_PQ & DiskANN Recall vs Memory Tuning

## Choosing the Right Vector Index
- **HNSW:** Best low-latency recall (95–99%+) when vectors fit in RAM. Set `M` (`16`–`32`) and `efConstruction` (`128`–`256`) at build time, and tune query-time `ef` >= `topK * 2` (typically `64`–`256`).
- **IVF_FLAT / IVF_SQ8:** Lower memory footprint; size `nlist` near `4 * sqrt(N)` and query `nprobe` between `16` and `64` based on offline recall benchmarks.
- **DiskANN:** Use for >50M vectors when RAM budgets cannot hold full HNSW graphs; back query nodes with fast local NVMe SSDs.
- Always normalize embeddings to unit L2 norm at both ingest and query time when using `IP` (Inner Product) to emulate cosine similarity without runtime division overhead.\n