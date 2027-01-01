---
name: kms-secrets-and-stack-reference-boundaries
description: Keep stack state encrypted and cross-stack dependencies explicit.
---
# KMS Secret Providers & Typed StackReference Contracts

## Operational Guidance
- Initialize production Pulumi stacks with a cloud KMS secrets provider (awskms:// or gcpkms://) so exported secrets never appear in plaintext inside stack state.
- Expose minimal read-only outputs across stacks via StackReference and protect stateful resources with protect: true.
