---
name: oci-module-signing-and-cosign-verify
description: Publish versioned Timoni modules to OCI registries and enforce Cosign signature verification at deploy time.
---
# OCI Module Distribution & Cosign Signature Verification

## Operational Guidance
- Publish Timoni modules with timoni mod push oci://... --version=<semver> --sign=cosign in CI so release artifacts are immutable, versioned, and cryptographically signed inside standard container registries.
- Pass --verify=cosign --certificate-identity-regexp=... during timoni apply and timoni bundle apply in production pipelines to reject unsigned or tampered module versions.
