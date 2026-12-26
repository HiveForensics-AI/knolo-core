# containerd CRI Runtime, OverlayFS Snapshotter & Registry Mirror Knowledge Pack

Kubernetes node runtime hygiene for containerd CRI v2 config, registry hosts.toml mirrors, and snapshotter disk garbage collection.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `ea81f16dbee5b7fb2100d771126e49f855f3fdef42785d29832065b291f2e00a` |
| State   | `sha256-6516185116d72dc0004d3ae0a11657cbdee416dcace4fa377cc65fe5b669d794` |
| Bundle  | `sha256-b2edcf6dc83627e1350d92c16849eb097bb98eea12bcfcd735de4a1ba56b89f1` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `containerd-cri-cgroup-hardening` | Practical rules & verification checklist |
| `containerd-registry-hosts-mirrors` | Practical rules & verification checklist |
| `containerd-snapshotter-gc-disk` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/containerd-runtime-isolation-pack/build.mjs
node examples/containerd-runtime-isolation-pack/verify.mjs
```
