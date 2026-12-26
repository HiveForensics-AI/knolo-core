# Tensor Parallelism, NCCL Health & Structured Outputs

## Multi-GPU Serving Hygiene
- Use `--tensor-parallel-size` only within a single NVLink/NVSwitch node; across PCIe-only GPUs or multi-node Ethernet, prefer data-parallel replicas behind a prefix-aware router.
- Enforce `--enforce-eager` only for debugging; in production keep CUDA Graphs enabled so small-batch decode avoids Python dispatch bottlenecks.
- When serving JSON Schema or regex-constrained outputs (`guided_json`), pre-warm or cache compiled FSM grammars and set strict `max_tokens` ceilings so malformed grammars cannot stall the tokenizer thread.\n