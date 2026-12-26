# Grafana Tempo Tail Sampling, TraceQL & Compaction Pack

An original Apache-2.0 Knowledge Pack for distributed tracing engineers hardening OpenTelemetry tail-sampling routers, Tempo Parquet block compaction, TraceQL metrics generators, and span limits.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `b743f8b4e86e84a6cb882f6b62f494644591e96108d4cd197f03119df7bed006` |
| State   | `sha256-894e16fbf1cc44e4d759afee283f9f0e897a6eb6bbf91679a59be8a735125a4f` |
| Bundle  | `sha256-2d8d5d4c0114b1a6d62883891fdefd368ceb83081a7e7377bf28c39b3c8490df` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `trace-id-aware-tail-sampling` | Practical rules & verification checklist |
| `parquet-blocks-and-compactor-tuning` | Practical rules & verification checklist |
| `metrics-generator-and-span-cardinality` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/grafana-tempo-trace-sampling-pack/build.mjs
node examples/grafana-tempo-trace-sampling-pack/verify.mjs
```
