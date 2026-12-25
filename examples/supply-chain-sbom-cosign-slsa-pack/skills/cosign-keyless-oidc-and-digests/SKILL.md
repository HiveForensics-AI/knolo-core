---
name: cosign-keyless-oidc-and-digests
description: Sign container images by SHA-256 digest with Sigstore Cosign and verify exact OIDC issuer and workflow identity.
---
# Sigstore Cosign Keyless Signing & Immutable Digest Verification

## Cryptographic Identity Pinning
- Always sign and verify OCI images by immutable `@sha256:...` digest, never mutable tags like `:latest` or `:v1.2`.
- When verifying keyless Cosign signatures, enforce both `--certificate-oidc-issuer` (e.g. `https://token.actions.githubusercontent.com`) and an exact `--certificate-identity-regexp` pinning the org, repo, and release workflow ref.
