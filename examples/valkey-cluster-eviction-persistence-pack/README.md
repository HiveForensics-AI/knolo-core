# Valkey Cluster Failover, Eviction & Persistence Pack

An original Apache-2.0 Knowledge Pack for caching and backend agents hardening Valkey Cluster hash-slots, maxmemory eviction policies, AOF/RDB fork memory safety, and hot-key mitigation.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `f42b9f48bcef48222e49794d5b94d8097bdd99b0149a24a7f2d16a306e8b4d97` |
| State   | `sha256-3a346122461f31c7ca31514cd23049a2c2f8bc40b2172bc6fe2d3f7049205cce` |
| Bundle  | `sha256-cb7e385ca74ebc7aa7cdfb3f65afef72e2a8750e1768d939b005574786ae1418` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `maxmemory-eviction-and-fork-headroom` | Practical rules & verification checklist |
| `cluster-hash-slots-and-failover-safety` | Practical rules & verification checklist |
| `blocking-commands-and-bigkey-hygiene` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/valkey-cluster-eviction-persistence-pack/build.mjs
node examples/valkey-cluster-eviction-persistence-pack/verify.mjs
```
