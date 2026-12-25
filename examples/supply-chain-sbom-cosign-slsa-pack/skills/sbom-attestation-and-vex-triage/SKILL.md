---
name: sbom-attestation-and-vex-triage
description: Attach build-time CycloneDX/SPDX SBOMs as OCI attestations and separate reachable CVEs with VEX documents.
---
# CycloneDX/SPDX SBOM Attestation & VEX Vulnerability Triage

## Continuous Vulnerability Governance
- Generate CycloneDX or SPDX SBOMs at build time from lockfiles plus final container layers, attach them as signed OCI attestations, and scan stored SBOMs daily as new CVEs publish without rebuilding images.
- Pair automated CVE gates with signed VEX (`not_affected` with justification) statements so teams focus patch velocity on reachable, exploitable dependencies.
