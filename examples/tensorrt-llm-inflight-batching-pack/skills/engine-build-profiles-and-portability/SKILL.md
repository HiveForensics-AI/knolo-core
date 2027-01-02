# TensorRT-LLM Engine Compilation & SM-Architecture Pinning

## Avoiding Runtime Deserialization Failures
Compiled TensorRT-LLM `.engine` plan files are tightly bound to the exact GPU compute capability (`sm_89`, `sm_90`), TensorRT version, CUDA toolkit, and `tp_size` / `pp_size` used at build time.
- Always compile engines on the exact target GPU SKU (or container image pinned by digest) and tag engine artifacts with `{model}-{trtllm_ver}-{sm_arch}-tp{N}`.
- Size `--max_batch_size`, `--max_input_len`, `--max_seq_len`, and `--max_num_tokens` to real production p99.9 traffic envelopes; oversizing `max_num_tokens` unnecessarily bloats scratchpad workspace memory and steals KV-cache blocks.\n