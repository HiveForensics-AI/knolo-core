# BentoML Adaptive Micro-Batching, Multi-Worker GPU Serving & OCI Bento Packaging Knowledge Pack

Original Apache-2.0 engineering runbook covering BentoML service runner isolation, adaptive batching latency caps, pinned OCI container builds, and readiness probes.

## Included Skills
- `adaptive-batching-and-latency-bounds` - Adaptive Micro-Batching & p99 Latency Guardrails
- `deterministic-bento-builds-and-model-store` - Reproducible bentofile.yaml Packaging & Model Version Pinning
- `gpu-readiness-probes-and-metrics` - Model Warmup Probes & Queue-Depth Autoscaling

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 96c7f10393ac1bb9c7ab51ceed4613680c12c876a3806001836cc26c04f7485d`)
- Verified `stateRoot`: `sha256-d711e5bec830e0438135218a45e9c79c5bb7e53afeb7c3f68eba2f6190ce45a9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bentoml-adaptive-batching-gpu-serving-pack/build.mjs
node examples/bentoml-adaptive-batching-gpu-serving-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
