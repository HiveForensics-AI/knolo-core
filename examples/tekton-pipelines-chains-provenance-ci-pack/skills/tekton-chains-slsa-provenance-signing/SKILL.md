---
name: tekton-chains-slsa-provenance-signing
description: Sign built container digests and generate SLSA provenance attestations automatically with Tekton Chains.
---
# Tekton Chains KMS Signing & OCI SLSA Provenance Attestations

## Operational Guidance
- Emit IMAGE_URL and IMAGE_DIGEST Task results following Tekton Chains type-hint conventions so Chains automatically signs the built OCI image and uploads an in-toto SLSA provenance attestation.
- Back Chains signing with KMS or keyless Fulcio/Rekor verification policies enforced in Kubernetes admission controllers (Kyverno/Gatekeeper) before production deployment.
