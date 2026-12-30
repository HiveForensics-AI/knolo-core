---
name: in-toto-attestation-and-grype-decoupling
description: Sign and attach Syft SBOMs via Cosign/ORAS and run continuous CVE rescans against stored SBOMs.
---
# Signed In-Toto SBOM Attestations & Decoupled CVE Rescanning

## Operational Guidance
- Attach signed SBOM predicates to image digests via cosign attest --predicate sbom.spdx.json --type spdxjson (or ORAS Referrers) so admission controllers can verify supply-chain provenance at deploy time.
- Feed persisted Syft SBOM JSON artifacts directly into Grype (grype sbom:sbom.cdx.json) on daily schedules so newly disclosed zero-day CVEs surface across all deployed releases without re-pulling gigabyte images.
