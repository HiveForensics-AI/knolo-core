# youki Rust OCI Container Runtime, Memory-Safe Namespace Isolation & Containerd Shim Ops Knowledge Pack

Original Apache-2.0 engineering runbook covering youki OCI runtime-spec compliance, containerd/CRI integration, cgroup v2 resource controls, and staging validation.

## Included Skills
- `containerd-runtimeclass-integration` - Opt-In containerd RuntimeClass Integration for youki
- `cgroup-v2-and-seccomp-compliance` - OCI Spec Compliance, Cgroup v2 & Seccomp Verification
- `binary-provenance-and-fleet-observability` - Release Checksum Verification & Runtime Error Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a486a86efc6a7017c8a86fcfb91bed0fb0dbee30577ea212fc304b41ecaa693f`)
- Verified `stateRoot`: `sha256-b3353aa26fcb29436a04127f0ac1c13803c279d69ef77c8d90e5b3192261de9c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/youki-rust-oci-container-runtime-pack/build.mjs
node examples/youki-rust-oci-container-runtime-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
