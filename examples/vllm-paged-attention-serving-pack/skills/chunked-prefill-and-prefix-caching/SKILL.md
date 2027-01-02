# Chunked Prefill & Automatic Prefix Caching

## Eliminating Decode Stalls
Without chunked prefill, a single 32k-token prompt monopolizes the GPU for hundreds of milliseconds and freezes every concurrent streaming decode request.
- Enable `--enable-chunked-prefill` and tune `--max-num-batched-tokens` (e.g. `2048`–`4096` for low-latency chat, `8192`–`16384` for offline throughput) so long prefills interleave cleanly with decode steps.
- Enable `--enable-prefix-caching` for agentic and RAG workloads that reuse shared system prompts or tool schemas; keep static instructions at the exact byte prefix of every prompt and place dynamic timestamps or request IDs at the end.

## Verification
- Compare `vllm:gpu_prefix_cache_hit_rate` before and after prompt-layout refactoring; healthy agent workloads achieve 60–90% prefix hit rate.\n