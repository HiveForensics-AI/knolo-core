# Traefik Ingress, Middleware Ordering & TLS Hardening Pack

An original Apache-2.0 Knowledge Pack for cloud edge and DevOps agents configuring Traefik v3 IngressRoute/Gateway API, forwardedHeaders trust boundaries, rate-limit middleware chains, and TLS cipher policies.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `6243493aaa8f9f0046fa8020a499dcd39c3f41ef8632a6dd63ab6fc8d29f974e` |
| State   | `sha256-3c7d41d116f6fa60df63ae68002c38821706a550b2c32f4dd3406c0696072584` |
| Bundle  | `sha256-0ef60d39061e46e547cf75c6452a33c899ab1682e6c46d29f815a853e5aedde8` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `forwarded-headers-and-ip-allowlist-trust` | Practical rules & verification checklist |
| `middleware-ordering-and-rate-limiting` | Practical rules & verification checklist |
| `tls-options-graceful-shutdown-and-timeouts` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/traefik-ingress-middlewares-tls-pack/build.mjs
node examples/traefik-ingress-middlewares-tls-pack/verify.mjs
```
