# Jump-Forward Structured Decoding & Data-Parallel Attention

## Low-Latency JSON & Multi-Replica Scaling
- Use SGLang's native `json_schema` / `regex` constrained decoding backend (xgrammar / outlines) with compressed FSM jump-forward so fixed JSON syntax tokens decode in bulk with negligible overhead.
- For MoE models with MLA (e.g. DeepSeek-style architectures), enable Data-Parallel Attention (`--enable-dp-attention`) to multiply effective KV-cache capacity and avoid duplicating attention KV blocks across tensor-parallel ranks.
- Expose Prometheus metrics (`--enable-metrics`) and track `cache_hit_rate`, `num_retracted_reqs`, and `time_to_first_token_seconds` continuously.\n