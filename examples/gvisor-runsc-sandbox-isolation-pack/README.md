# gVisor runsc Container Sandboxing, RuntimeClass Scheduling & Network/FS Performance Tuning Knowledge Pack

Original Apache-2.0 engineering runbook covering gVisor runsc RuntimeClass isolation for untrusted workloads, systrap vs KVM platforms, and directfs/overlay I/O optimization.

## Included Skills
- `runtimeclass-and-platform-selection` - gVisor runsc RuntimeClass Setup & Systrap Platform Tuning
- `directfs-and-overlay-io-optimization` - gVisor DirectFS & Ephemeral Overlay I/O Optimization
- `netstack-gso-and-syscall-compatibility` - Netstack Throughput Tuning & Syscall Compatibility Audits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ab3b3af60b49258117da4610d2d9d5ed0c346d5fbba3bbcf610c5389c2869d3e`)
- Verified `stateRoot`: `sha256-fbbc212f00e925fd262dc7574b4e8503468a0e11a263c1ae9d178e2ef2a8b2a5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gvisor-runsc-sandbox-isolation-pack/build.mjs
node examples/gvisor-runsc-sandbox-isolation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
