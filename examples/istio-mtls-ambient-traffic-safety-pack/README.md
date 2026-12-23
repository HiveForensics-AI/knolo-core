# Istio Strict mTLS, AuthorizationPolicy & Traffic Resilience Pack

An original Apache-2.0 Knowledge Pack for service-mesh agents enforcing Istio PeerAuthentication STRICT mTLS, default-deny AuthorizationPolicy, Sidecar scope isolation, and bounded retry budgets.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `272b1fc24390401b474613a09dc70d15d04436f8afe547fced04563324bf0836` |
| State   | `sha256-ceec5c617465ff6b79b84deead8e028a4c7e761b79317d631fc80fab8fcd5d9c` |
| Bundle  | `sha256-f9d8308832e1ed4dc2b6c7e532d462b133fe3625fc77f18c51f1710da9319913` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `strict-mtls-and-authorization-policies` | Practical rules & verification checklist |
| `sidecar-scope-and-xds-memory-control` | Practical rules & verification checklist |
| `retries-timeouts-and-outlier-detection` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/istio-mtls-ambient-traffic-safety-pack/build.mjs
node examples/istio-mtls-ambient-traffic-safety-pack/verify.mjs
```
