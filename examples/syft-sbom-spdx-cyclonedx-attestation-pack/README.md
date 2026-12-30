# Anchore Syft SPDX/CycloneDX SBOM Generation, Cataloger Selection & In-Toto Attestation Knowledge Pack

Original Apache-2.0 engineering runbook covering Syft multi-ecosystem SBOM generation, OCI image digest scanning, Cosign/ORAS SBOM attachment, and Grype downstream gating.

## Included Skills
- `digest-pinned-spdx-cyclonedx-generation` - Digest-Pinned SBOM Generation & Dual Format Output
- `cataloger-scoping-and-source-vs-image` - Cataloger Scoping & Eliminating Test-Fixture Noise
- `in-toto-attestation-and-grype-decoupling` - Signed In-Toto SBOM Attestations & Decoupled CVE Rescanning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 23c993d6bc7b5d43c5ae8c68856c108de1c074fc96272c677012a2be7c094820`)
- Verified `stateRoot`: `sha256-9db4f24df361a1b24976eb58540780d6bedf16bba92b3cb2c330ab3b688098d6`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/syft-sbom-spdx-cyclonedx-attestation-pack/build.mjs
node examples/syft-sbom-spdx-cyclonedx-attestation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
