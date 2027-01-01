# NVIDIA Triton Inference Server Dynamic Batching, Model Analyzer & MIG Pack

Original Apache-2.0 engineering runbook covering Triton dynamic_batching queue delays, instance_group GPU allocation, TensorRT engines, and model repository polling.

## Included Skills
- `dynamic-batching-and-instance-groups` - Dynamic Batching Queue Delays & Instance Group Sizing
- `explicit-model-control-and-health-gates` - Explicit Model Control & Readiness Probe Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 692ded04618bf80a01dd37da247fcca379bb0d34e176d3164afeb187f06dd8f2`)
- Verified `stateRoot`: `sha256-2f7ecb3a9654b81a8345d858ec3887d91881daecd69364460f38fb2c0cf9ece8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/triton-inference-server-dynamic-batching-ops-pack/build.mjs
node examples/triton-inference-server-dynamic-batching-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
