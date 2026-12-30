# Fermyon Spin WebAssembly HTTP Microservices, Key-Value/SQLite Stores & SpinKube Scheduling Knowledge Pack

Original Apache-2.0 engineering runbook covering Fermyon Spin spin.toml capability allowlists, SpinKube containerd-shim-spin deployment, and sub-millisecond cold-start Wasm APIs.

## Included Skills
- `capability-allowlists-and-spin-toml` - Spin Component Capability Allowlists & Least-Privilege Egress
- `spinkube-kubernetes-shim-and-oci-registry` - SpinKube SpinApp Scheduling & Immutable OCI Artifacts
- `deterministic-builds-and-otel-telemetry` - Reproducible Wasm Component Builds & OTLP Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 050d136ccf335ed2b1c0cb3fe5b1dec0d64eef5afcec5466a7003a162a8c87e8`)
- Verified `stateRoot`: `sha256-8284571eba38ac6b719fbe9a59dedc05d87eb29038966a4021f46ab2c520e8c5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/spin-fermyon-wasm-microservices-pack/build.mjs
node examples/spin-fermyon-wasm-microservices-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
