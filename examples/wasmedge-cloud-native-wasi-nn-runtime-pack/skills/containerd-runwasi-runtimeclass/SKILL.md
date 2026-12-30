---
name: containerd-runwasi-runtimeclass
description: Schedule WasmEdge pods cleanly alongside Linux containers via containerd-shim-wasmedge-v1 RuntimeClass.
---
# Kubernetes containerd-shim-wasmedge RuntimeClass Integration

## Operational Guidance
- Register containerd-shim-wasmedge-v1 on labeled worker pools and bind lightweight edge/microservice pods via runtimeClassName: wasmedge using minimal FROM scratch OCI images containing only the compiled .wasm module.
- Keep Kubernetes memory limits, liveness probes, and NetworkPolicies attached identically to WasmEdge pods so cluster observability and zero-trust controls stay uniform across containers and Wasm workloads.
