# Kata Containers Hardware-Isolated MicroVMs, RuntimeClass, Firecracker/Cloud-Hypervisor & Sizing Pack

Original Apache-2.0 engineering runbook covering Kata Containers Kubernetes RuntimeClass setup, virtio-fs vs devicemapper storage, memory overhead, and multi-tenant sandboxing.

## Included Skills
- `runtimeclass-and-hypervisor-selection` - Kubernetes RuntimeClass & Cloud-Hypervisor/QEMU Selection
- `virtiofs-vs-block-and-memory-overhead` - virtio-fs Cache Tuning, Overhead Budgeting & Pod Limits
- `kata-runtime-checks-and-network-isolation` - kata-runtime Check Diagnostics & Strict CNI Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a952f9b8fc7262f82a7232f35fe1ec34502bdafeee4b377587af2fe4a6967ec7`)
- Verified `stateRoot`: `sha256-e8dee78e146594a0ddcd0f2a570f2a5a9104ad57b3cc7101e3a098cb500b4b34`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kata-containers-microvm-isolation-k8s-pack/build.mjs
node examples/kata-containers-microvm-isolation-k8s-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
