# CNCF wasmCloud WASI 0.2 Component Lattice, Capability Providers & Wadm Declarative Scheduling Knowledge Pack

Original Apache-2.0 engineering runbook covering wasmCloud NATS-backed lattices, WASI 0.2 WIT capability boundaries, wadm declarative OAM manifests, and OCI component signing.

## Included Skills
- `wit-capability-boundaries-and-least-privilege` - WASI 0.2 WIT Capability Isolation & Explicit Link Scoping
- `wadm-declarative-manifests-and-spread` - Declarative wadm OAM Scheduling & Multi-Region Spreadscalers
- `nats-lattice-security-and-otel-tracing` - NATS Lattice Authentication & Distributed OTLP Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 68f5fc44c5c0569575ec7f27994b5d6675eb65386196817028a433f0b237d4ff`)
- Verified `stateRoot`: `sha256-cd6bc2891ff60714e219f15dab9df97e0f0c9bb7c3fc2b2028269832f84d91fa`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/wasmcloud-wasi-component-lattice-pack/build.mjs
node examples/wasmcloud-wasi-component-lattice-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
