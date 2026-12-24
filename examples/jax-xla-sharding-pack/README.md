# JAX XLA Compilation Cache, SPMD Sharding & PRNG Determinism Knowledge Pack

Production ML compute practices for JAX JIT recompilation prevention, GSPMD NamedSharding meshes, and explicit PRNG key splitting.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `1d026aaad911bfd65fb3b3f70e28cc8543f7f04f5275d07a31397a66d2c8a1db` |
| State   | `sha256-a6f15618e2514bd826a66b8958fce52ded0b501b085b4a633fb7a5eb47e630da` |
| Bundle  | `sha256-7c9c5a74795903bda5756172b8600619813ea63bee2c0d469634adb2df361948` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `jax-jit-compilation-cache` | Practical rules & verification checklist |
| `jax-spmd-named-sharding` | Practical rules & verification checklist |
| `jax-prng-determinism-checkpointing` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/jax-xla-sharding-pack/build.mjs
node examples/jax-xla-sharding-pack/verify.mjs
```
