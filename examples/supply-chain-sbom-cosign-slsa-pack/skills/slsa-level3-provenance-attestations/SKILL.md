---
name: slsa-level3-provenance-attestations
description: Generate non-falsifiable SLSA provenance attestations from isolated CI builders and verify them before deploy.
---
# SLSA Level 3 Build Provenance & Isolated Release Builders

## Non-Falsifiable Provenance
- Generate in-toto SLSA (`slsa`) v1.0 provenance attestations in a dedicated, ephemeral CI job separate from user-modifiable build scripts so compromised build steps cannot forge provenance metadata.
- Bind source commit SHA, builder ID, and build parameters into the signed attestation and verify them in Kubernetes admission controllers (Kyverno/OPA Gatekeeper) before scheduling pods.
