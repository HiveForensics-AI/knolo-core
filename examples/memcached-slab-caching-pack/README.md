# Memcached Slab Automove, Consistent Hashing & Stampede Mitigation Knowledge Pack

High-throughput caching rules for Memcached slab class tuning, Ketama consistent hashing, and probabilistic early expiration against cache stampedes.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `2acb39f7fe65e3e15cd17c954088ab3a8482770f1fec21de8cb37d830245687d` |
| State   | `sha256-3dccd2b94e15c303aa7c15ead9c2ac419b3657600454f5a3ac3c6bdc41107859` |
| Bundle  | `sha256-fd5d70141c31fd5814472df350a4e06174c5f4d6a8738a4f7bfe3bf4f9707bdc` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `memcached-slab-class-automove` | Practical rules & verification checklist |
| `memcached-consistent-hashing-failover` | Practical rules & verification checklist |
| `memcached-stampede-lease-protection` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/memcached-slab-caching-pack/build.mjs
node examples/memcached-slab-caching-pack/verify.mjs
```
