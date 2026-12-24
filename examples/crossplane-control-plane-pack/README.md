# Crossplane Compositions, ProviderConfig Isolation & Drift Reconciliation Knowledge Pack

Production guardrails for Crossplane XRDs, composition function pipelines, multi-tenant ProviderConfig credentials, and deletionPolicy safety.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `c3b3e662ffe9f0c68be16c1b5a8a7ea7c83e83da9a5354f5d62be84afcfb27ab` |
| State   | `sha256-d3ab853e1ee86f57df9609934818a9ddb6f3ee0a613ffa373901352b2fc9aa94` |
| Bundle  | `sha256-72e54c335083da1cf17009384b098315b7b870d88544bc66271340304be984d9` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `crossplane-composition-pipelines` | Practical rules & verification checklist |
| `crossplane-providerconfig-isolation` | Practical rules & verification checklist |
| `crossplane-drift-and-deletion-policy` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/crossplane-control-plane-pack/build.mjs
node examples/crossplane-control-plane-pack/verify.mjs
```
