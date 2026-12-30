# crun Lightweight C OCI Container Runtime, Cgroup v2 Delegation & Wasm/Seccomp Hardening Knowledge Pack

Original Apache-2.0 engineering runbook covering crun low-memory fast container startup, strict cgroup v2 limits, seccomp-notify/LSM profiles, and rootless execution.

## Included Skills
- `low-footprint-startup-and-cgroup-v2` - crun Fast Pod Startup & Native Cgroup v2 Efficiency
- `rootless-userns-and-seccomp-profiles` - Rootless User Namespaces & Strict Seccomp Enforcement
- `wasm-handlers-and-version-pinning` - Node-Fleet Runtime Pinning & Optional Wasm Handler Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f21b2ec8d450fde6bf17b435e05a577e93f969201c27fd1c84ad240587815d23`)
- Verified `stateRoot`: `sha256-fd86ac440052e2afd9f0160873fb47fe6cedc43f596648144de18075360a5f76`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/crun-lightweight-c-oci-runtime-pack/build.mjs
node examples/crun-lightweight-c-oci-runtime-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
