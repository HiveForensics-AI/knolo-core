# Apache Airflow DAG Idempotency, Top-Level Parse & Pools Pack

An original Apache-2.0 Knowledge Pack for data-platform agents eliminating Airflow scheduler parse storms, non-idempotent backfills, XCom bloat, and sensor worker deadlocks.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `032db49123678a17e4a73800107cb0fec5628f07c6b0d47e179d27d00c3c37f0` |
| State   | `sha256-ea0edd5f0772896a5d941c5d8802d8b1c7881c8f618e5935b391a803868f0343` |
| Bundle  | `sha256-e64895524ae45abdb1a3b458e6563b43ea67286f354b6c571285b1bf1da229f6` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `top-level-parse-and-scheduler-hygiene` | Practical rules & verification checklist |
| `data-interval-idempotency-and-backfills` | Practical rules & verification checklist |
| `deferrable-sensors-pools-and-xcom` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/apache-airflow-dag-idempotency-pack/build.mjs
node examples/apache-airflow-dag-idempotency-pack/verify.mjs
```
