# dbt Model Contracts, Incremental Microbatch & Slim CI Knowledge Pack

Analytics engineering practices for dbt enforced SQL contracts, idempotent incremental models, and state-deferred Slim CI pull request validation.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `f3ce58387b5d81af6a2b9bc61b584be9cf7b915e61cdf88d233d84a851984d81` |
| State   | `sha256-98d9dfa42a2999ee61a27a7bf0b0dfb1cbb652b53806b0a0d2f28b3ea2eba653` |
| Bundle  | `sha256-b37b77bfe89b09e240d7990893403c2c2867de09434a5b1847692b65d31ead43` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `dbt-model-contracts-versions` | Practical rules & verification checklist |
| `dbt-incremental-idempotency-microbatch` | Practical rules & verification checklist |
| `dbt-slim-ci-state-deferral` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/dbt-analytics-governance-pack/build.mjs
node examples/dbt-analytics-governance-pack/verify.mjs
```
