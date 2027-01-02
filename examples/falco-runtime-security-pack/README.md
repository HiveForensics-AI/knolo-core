# Falco Modern eBPF Probes, Custom Rules Tuning & Sidekick Alert Routing Knowledge Pack

Kubernetes runtime threat detection operations for Falco modern CO-RE eBPF drivers, false-positive rule overrides, and Falcosidekick SIEM routing.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `e266c7849dd3849966c4336a8f883192d6d943c9321a66573fbe64ac4fdfa6b2` |
| State   | `sha256-5333f191502dbe9f7585ada4074ed5e4fc4f40441a252afac369549b1d336382` |
| Bundle  | `sha256-e62f45ea3fa8a48039a13770d37ad618ffb29a324af090f7a56b2df3f1f750c0` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `falco-modern-ebpf-deployment` | Practical rules & verification checklist |
| `falco-custom-rules-override-tuning` | Practical rules & verification checklist |
| `falco-sidekick-siem-routing` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/falco-runtime-security-pack/build.mjs
node examples/falco-runtime-security-pack/verify.mjs
```
