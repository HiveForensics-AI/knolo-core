# VictoriaMetrics High-Cardinality Indexing & MetricsQL Pack

An original Apache-2.0 Knowledge Pack for observability agents governing VictoriaMetrics inverted-index churn, vmagent relabeling, vmstorage replication, and MetricsQL query guardrails.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `89d1c5a1ded4312b6e523a0abe89867fc09af1c825a192921c05c5d86c4effd6` |
| State   | `sha256-87e4f331450edb49e8ac221f4f864d835e9abe3e11a3fd56705e138f25fff7c9` |
| Bundle  | `sha256-1d15adb567426fae70a217c03d9a03a0e15ad19995df2f49a917bbf5833ef734` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `cardinality-control-and-indexdb-churn` | Practical rules & verification checklist |
| `vmagent-buffering-and-cluster-replication` | Practical rules & verification checklist |
| `metricsql-query-safety-and-downsampling` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/victoriametrics-high-cardinality-promql-pack/build.mjs
node examples/victoriametrics-high-cardinality-promql-pack/verify.mjs
```
