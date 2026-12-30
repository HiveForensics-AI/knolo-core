# CNCF WasmEdge Cloud-Native WebAssembly Runtime, AOT Compilation & WASI-NN/Kubernetes Shims Knowledge Pack

Original Apache-2.0 engineering runbook covering WasmEdge wasmedgec AOT speedups, containerd runwasi shim deployment, WASI-NN inference isolation, and resource bounds.

## Included Skills
- `wasmedgec-aot-compilation-and-caching` - WasmEdge AOT Compilation (wasmedgec) & Architecture Pinning
- `containerd-runwasi-runtimeclass` - Kubernetes containerd-shim-wasmedge RuntimeClass Integration
- `wasi-nn-and-socket-capability-bounds` - Scoped WASI-NN Model Paths & Host Capability Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0afc4df8c8e9f907ebef00ab8d9aa9c2556564f22a3b3993e7c45a1eef93a85a`)
- Verified `stateRoot`: `sha256-fc8ca91cfff253b3b470a8a4a6c8c01a03709bdcc19f3857c6b91c9a238f5a1a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wasmedge-cloud-native-wasi-nn-runtime-pack/build.mjs
node examples/wasmedge-cloud-native-wasi-nn-runtime-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
