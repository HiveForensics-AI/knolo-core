# Grafana Loki Label Cardinality, LogQL & Retention Pack

An original Apache-2.0 Knowledge Pack for observability engineers preventing Loki stream-explosion OOMs, optimizing LogQL line-filter ordering, and tuning TSDB/compactor retention safely.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `9bcd9f6a5834fbbb295ccfa2ebc65158b172adc3fd5acf7c87e0649120cc6346` |
| State   | `sha256-077acecc452dc5f23d11bdcab27f39e27b7458c5133df06e873988a6c538f56f` |
| Bundle  | `sha256-9e6826f22f88e33245d78020f4b2061f3c3fd4289f4548de205bfed1fc2085a4` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `low-cardinality-labels-and-structured-metadata` | Practical rules & verification checklist |
| `logql-filter-ordering-and-recording-rules` | Practical rules & verification checklist |
| `tsdb-compactor-retention-and-wal` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/grafana-loki-logql-cardinality-pack/build.mjs
node examples/grafana-loki-logql-cardinality-pack/verify.mjs
```
