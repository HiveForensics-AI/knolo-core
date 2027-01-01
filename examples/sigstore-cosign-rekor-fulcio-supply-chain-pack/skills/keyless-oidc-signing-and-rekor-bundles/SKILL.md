---
name: keyless-oidc-signing-and-rekor-bundles
description: Sign release artifacts from CI without managing static long-lived private keys.
---
# Fulcio OIDC Keyless Signing & Offline Rekor Bundles

## Operational Guidance
- Sign container digests (never mutable tags) in GitHub Actions/GitLab CI with cosign sign using OIDC workload identity tokens and verify --certificate-identity-regexp plus --certificate-oidc-issuer strictly.
- Export signed Sigstore bundles (--bundle) so air-gapped verification environments can validate Rekor inclusion proofs offline.
