---
name: slsa-provenance-attestations
description: Bind build inputs, source commits, and CI runners cryptographically to releases.
---
# In-Toto SLSA Provenance Attestation Verification

## Operational Guidance
- Attach signed in-toto SLSA provenance predicates with cosign attest --type slsaprovenance and enforce Rego/CUE policy checks via cosign verify-attestation before deployment.
- Pin verification trust roots via TUF metadata updates rather than hardcoding single root certificates.
