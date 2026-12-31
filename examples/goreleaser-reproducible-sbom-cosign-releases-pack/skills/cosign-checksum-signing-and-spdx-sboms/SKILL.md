---
name: cosign-checksum-signing-and-spdx-sboms
description: Attach Syft SPDX SBOMs and Cosign keyless OIDC bundles to GoReleaser checksums and OCI images.
---
# Keyless Cosign Bundles & Automated Syft SPDX SBOMs

## Operational Guidance
- Enable sboms: [{ artifacts: archive }] and signs: [{ cmd: cosign, artifacts: checksum, args: ['sign-blob', '--yes', '--output-signature=${signature}', '--output-certificate=${certificate}', '${artifact}'] }] using GitHub Actions id-token: write.
- Run goreleaser check and goreleaser release --snapshot --clean on pull requests to catch template, archive, and nFPM packaging regressions before tagging.
