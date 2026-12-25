---
name: docker-sbom-cosign-provenance
description: Generating SPDX/CycloneDX SBOMs, keyless Cosign signatures, and admission-time signature verification.
---

# Container SBOM Attestations, SLSA Provenance & Cosign Verification

## End-to-End Provenance
- Build with `--sbom=true --provenance=mode=max` and sign image digests with Cosign keyless OIDC attestations; enforce signature and CVE policy checks at cluster admission before scheduling pods.
