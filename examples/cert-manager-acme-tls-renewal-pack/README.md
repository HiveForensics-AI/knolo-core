# cert-manager ACME DNS-01, Renewal Safety & Private PKI Pack

An original Apache-2.0 Knowledge Pack for Kubernetes platform agents avoiding ACME rate limits, configuring DNS-01 propagation checks, enforcing safe renewal windows, and rotating private CA issuers.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `3682c6ee232945ed88867e9cbdf5027d82e200cd5fd33d77325c17f0b1e30497` |
| State   | `sha256-7029eb8d8f8fb77f71c6ca0f51fa97d133dcac389ef2596757f38d6feb025068` |
| Bundle  | `sha256-8a2810da075d2fdd9bca76c63b91c6f73db40f2dcfe3e90fc2c84711765502bc` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `acme-rate-limits-and-staging-issuers` | Practical rules & verification checklist |
| `dns01-propagation-and-least-privilege-iam` | Practical rules & verification checklist |
| `private-ca-rotation-and-trust-manager` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/cert-manager-acme-tls-renewal-pack/build.mjs
node examples/cert-manager-acme-tls-renewal-pack/verify.mjs
```
