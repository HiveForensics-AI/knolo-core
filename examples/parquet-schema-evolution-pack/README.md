# Apache Parquet Schema Evolution & Physical Types Pack

An original Apache-2.0 Knowledge Pack for data and platform agents validating Parquet logical/physical type compatibility, INT96 deprecation, field-ID binding, and backward-safe schema migrations.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `c4dc0f79f5acea38b401854a6257e1e7f5933ee8a30696339e17b47910c3ee6d` |
| State   | `sha256-e47c915283159ca5418eb432e0b7ee7ca45ef290246bd2329ce3743295c7c553` |
| Bundle  | `sha256-16672684b01014600d66bdc9be5e0bc542e3787496d5ed096a8d36769b7573ae` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `field-id-binding-and-column-renames` | Practical rules & verification checklist |
| `timestamps-int96-and-logical-types` | Practical rules & verification checklist |
| `dictionary-fallback-and-encoding-safety` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/parquet-schema-evolution-pack/build.mjs
node examples/parquet-schema-evolution-pack/verify.mjs
```
