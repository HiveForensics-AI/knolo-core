# Podman Rootless Containers, systemd Quadlets & UserNS Isolation Knowledge Pack

Daemonless Linux container operations for Podman rootless subuid/subgid mapping, declarative systemd Quadlet units, and auto-update rollback safety.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `3726b13e2594e949a5bb609f368b3472271a696fb63225c7788e4f876d5337da` |
| State   | `sha256-6c58b8e293d07c38ae3f2b041db5e25ce690e99ce82766ff8bc710665d9ada40` |
| Bundle  | `sha256-ff5cf1ec722e225377c0e58806d6f9901cc985269d5865dacde01076ce696a40` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `podman-rootless-userns-isolation` | Practical rules & verification checklist |
| `podman-systemd-quadlet-units` | Practical rules & verification checklist |
| `podman-auto-update-rollback` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/podman-rootless-quadlet-pack/build.mjs
node examples/podman-rootless-quadlet-pack/verify.mjs
```
