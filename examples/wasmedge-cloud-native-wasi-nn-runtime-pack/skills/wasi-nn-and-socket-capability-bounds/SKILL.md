---
name: wasi-nn-and-socket-capability-bounds
description: Configure WasmEdge WASI-NN backends and explicit directory/socket grants without exposing full host access.
---
# Scoped WASI-NN Model Paths & Host Capability Isolation

## Operational Guidance
- Load GGUF/ONNX/PyTorch models through WasmEdge WASI-NN plugins from read-only mounted model volumes (--dir) with explicit thread and GPU-layer limits so inference plugins cannot starve sibling host workloads.
- Avoid passing broad --dir /:. filesystem mappings to WasmEdge CLI or embedded SDK hosts; expose only explicit narrow data directories and required outbound network endpoints.
