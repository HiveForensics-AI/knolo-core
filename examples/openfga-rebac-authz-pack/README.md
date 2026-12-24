# OpenFGA ReBAC Authorization Models, Tuple Hygiene & Check Latency Knowledge Pack

Production authorization engineering for OpenFGA Zanzibar-style ReBAC models, conditional tuple writes, and bounded Check/ListObjects latency.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `aff29679fb61883f1126e938ee88a304763943922103c5d4e53a003a7be5ae91` |
| State   | `sha256-7ead84b2690860b4fe7ca9176d6d691a1f96498435fb4f7577b8a9b3d07ba51f` |
| Bundle  | `sha256-a5fe38fc13fffdbd6c958965de8a7235572270916fc4348a53d9dd5c8f45ff8f` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `openfga-model-versioning-tests` | Practical rules & verification checklist |
| `openfga-tuple-lifecycle-consistency` | Practical rules & verification checklist |
| `openfga-check-caching-datastore` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/openfga-rebac-authz-pack/build.mjs
node examples/openfga-rebac-authz-pack/verify.mjs
```
