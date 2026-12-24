# Caddy Automatic TLS, Reverse Proxy Health Checks & Graceful Reload Knowledge Pack

Operational patterns for Caddy ACME certificate storage clustering, active/passive upstream health probes, and zero-downtime Admin API reloads.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `f9e54ceb51352c334263c9efee6a4984398252b91d598b6bf1065f6864bba319` |
| State   | `sha256-aa65f71243e4054ebd1a3cfbf65ee4c2dd8957ff9622b437f3450e50c758192c` |
| Bundle  | `sha256-de6e9cbe93b09c94dcd6d172e085224d75bebb4641343fac7baf4d2d2d268045` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `caddy-acme-storage-clustering` | Practical rules & verification checklist |
| `caddy-reverse-proxy-health` | Practical rules & verification checklist |
| `caddy-admin-graceful-reload` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/caddy-tls-proxy-pack/build.mjs
node examples/caddy-tls-proxy-pack/verify.mjs
```
