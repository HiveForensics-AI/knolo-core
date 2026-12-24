# MLflow Tracking Store, Model Aliases & Reproducible Signature Knowledge Pack

MLOps governance practices for MLflow PostgreSQL/S3 tracking backends, alias-based champion/challenger promotion, and enforced model signatures.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `e0982f0e278e5d2ed86dfca25686d9ce05da91c9c15b2cffed4ca7a6793d26dd` |
| State   | `sha256-af9b5f90ed94cadbe93587f1dbb6e35d839d98878631a011f7f079636eba155d` |
| Bundle  | `sha256-cc4e9045ec1a3645259a147381b895e21d9e30910904cad9bd025ea30dead7bd` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `mlflow-tracking-backend-security` | Practical rules & verification checklist |
| `mlflow-model-aliases-promotion` | Practical rules & verification checklist |
| `mlflow-signatures-environment-reproducibility` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/mlflow-model-registry-pack/build.mjs
node examples/mlflow-model-registry-pack/verify.mjs
```
