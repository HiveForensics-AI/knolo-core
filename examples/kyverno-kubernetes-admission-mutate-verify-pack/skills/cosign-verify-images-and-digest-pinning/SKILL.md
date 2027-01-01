---
name: cosign-verify-images-and-digest-pinning
description: Block unsigned or mutable container tags before pods schedule.
---
# Cosign Image Signature Verification & Digest Mutation

## Operational Guidance
- Use Kyverno verifyImages rules with Cosign keyless OIDC issuer/subject constraints or KMS public keys and enable mutateDigest: true so pods always pull immutable SHA-256 digests.
- Verify SLSA provenance attestations in enforce mode for production namespaces while running Audit mode in developer sandboxes.
