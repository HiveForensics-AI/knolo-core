# Firecracker MicroVM Jailer Isolation & Snapshot Safety Pack

An original Apache-2.0 Knowledge Pack for cloud-runtime and sandbox agents hardening Firecracker microVMs with the Jailer chroot, cgroup/seccomp boundaries, rate-limited virtio devices, and post-restore RNG uniqueness.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `0352e919cf578c2883812155858313cb4126f17d562b6a287f69874f5c3020c0` |
| State   | `sha256-2d227dc4cb504191ebd0902a68e6ad281a06b17a38de113a3f8c3600213f2483` |
| Bundle  | `sha256-6eebd986ba97c036ed0ae217cdd60fce676d385786e2738c16fe0650f53bceb3` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `jailer-isolation-and-seccomp-hardening` | Practical rules & verification checklist |
| `snapshot-restore-entropy-and-network-uniqueness` | Practical rules & verification checklist |
| `virtio-rate-limiters-and-ephemeral-disk-hygiene` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/firecracker-microvm-jailer-snapshot-pack/build.mjs
node examples/firecracker-microvm-jailer-snapshot-pack/verify.mjs
```
