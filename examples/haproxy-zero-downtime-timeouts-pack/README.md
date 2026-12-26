# HAProxy Zero-Downtime Reload, Timeouts & Health-Check Pack

An original Apache-2.0 Knowledge Pack for SRE and networking agents configuring HAProxy explicit timeouts, seamless socket reloads, health-check thresholds, and stick-table rate limiting.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `b0df4427389fddc835750b070e7474f25b8709a2694cfc8ba644a2d634480049` |
| State   | `sha256-a50a7d1e625e5a42c63abd194437cfbc7324da8b08c5d1d22b30b686dbf8b10b` |
| Bundle  | `sha256-ed0336dd07a6b5f6874c21f64cb1ee4776c0475d3690046ece59b9c3dd809b3c` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `explicit-timeouts-and-connection-limits` | Practical rules & verification checklist |
| `seamless-reloads-and-graceful-drain` | Practical rules & verification checklist |
| `health-checks-and-stick-table-rate-limits` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/haproxy-zero-downtime-timeouts-pack/build.mjs
node examples/haproxy-zero-downtime-timeouts-pack/verify.mjs
```
