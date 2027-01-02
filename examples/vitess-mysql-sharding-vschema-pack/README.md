# Vitess MySQL Sharding, VSchema Vindexes & VReplication Pack

An original Apache-2.0 Knowledge Pack for database reliability agents designing Vitess VSchema primary vindexes, avoiding cross-shard scatter queries, running VReplication Reshard/MoveTables safely, and sizing VTGate/VTTablet pools.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `4cc8e44c07f1e898a66d7cfa2906c6687a712a75fb129b341909c64031c97e02` |
| State   | `sha256-4cd59d4751e79bc3d3d3e7296c5f42fa6299e31219ef578df7b1be2554e43902` |
| Bundle  | `sha256-76ce222f3de31109c7056f742aa7b6d1c7ada63b7fe02d079ddc7ec79334e8e6` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `vschema-primary-vindex-and-scatter-avoidance` | Practical rules & verification checklist |
| `vreplication-reshard-and-cutover-safety` | Practical rules & verification checklist |
| `vttablet-pools-and-online-ddl` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/vitess-mysql-sharding-vschema-pack/build.mjs
node examples/vitess-mysql-sharding-vschema-pack/verify.mjs
```
