# Software Supply Chain SLSA Provenance, Cosign Keyless Signing & SBOM Verification Knowledge Pack

Original Apache-2.0 engineering runbook covering SLSA Level 3 hermetic provenance, Sigstore Cosign OIDC verification, CycloneDX/SPDX SBOM attestation, and admission enforcement.

## Included Skills
- `cosign-keyless-oidc-and-digests` - Sigstore Cosign Keyless Signing & Immutable Digest Verification
- `slsa-level3-provenance-attestations` - SLSA Level 3 Build Provenance & Isolated Release Builders
- `sbom-attestation-and-vex-triage` - CycloneDX/SPDX SBOM Attestation & VEX Vulnerability Triage

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9a35faae9ed3b4dcb6609bd53af4cea800e45f9bfa652a1f5b1bf8de095b388a`)
- Verified `stateRoot`: `sha256-5660a1fb4dc2a7a6ab87dceac03be093e984a395bde177dbba110a1529435b8b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/supply-chain-sbom-cosign-slsa-pack/build.mjs
node examples/supply-chain-sbom-cosign-slsa-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
