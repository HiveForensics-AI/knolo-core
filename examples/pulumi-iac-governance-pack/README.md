# Pulumi Stack State Locking, Secrets Providers & CrossGuard Policy Knowledge Pack

Infrastructure-as-code production guardrails for Pulumi state backend concurrency, KMS secrets encryption, and CrossGuard Policy-as-Code enforcement.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `84d3e6e710401437915bc98884279fb9b6f0cc99b87450d11be672d80b6a6aab` |
| State   | `sha256-b5c5e3617604a6b6ddd903e42de6082a50cadc41d934965a3195c3fd05e1a293` |
| Bundle  | `sha256-fd181f4652f9e4e2be4593ee78c787c609f8c7ceb6cb05d73111d91d5b0e0155` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `pulumi-state-locking-drift` | Practical rules & verification checklist |
| `pulumi-kms-secrets-esc` | Practical rules & verification checklist |
| `pulumi-crossguard-policy-pack` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/pulumi-iac-governance-pack/build.mjs
node examples/pulumi-iac-governance-pack/verify.mjs
```
