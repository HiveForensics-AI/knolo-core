# Cilium eBPF CNI, Hubble & L7 NetworkPolicy Pack

An original Apache-2.0 Knowledge Pack for Kubernetes platform engineers hardening Cilium kube-proxy replacement, identity-based L3/L4/L7 policies, BPF map sizing, and DNS egress visibility.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `a64477a74631d2bea3dcf80db8f3eda463d9efc2512488340107e68bf34c76a1` |
| State   | `sha256-c5afb5af5f3415358dd0ba9f1bb095e65785fc17cca6024900a64bb7119174b5` |
| Bundle  | `sha256-c2332c0342173544348793123a843ce286e46715461185f51f1953b7dbfdb0a6` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `kube-proxy-replacement-and-bpf-maps` | Practical rules & verification checklist |
| `identity-based-policies-and-dns-egress` | Practical rules & verification checklist |
| `wireguard-encryption-and-node-rollouts` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/cilium-ebpf-network-policy-pack/build.mjs
node examples/cilium-ebpf-network-policy-pack/verify.mjs
```
