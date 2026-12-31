# GoReleaser Reproducible Multi-Arch Builds, Syft SBOMs, Cosign Signatures & Homebrew/OCI Distribution Knowledge Pack

Original Apache-2.0 engineering runbook covering GoReleaser deterministic CGO_ENABLED=0 builds, checksums + Cosign keyless signing, Syft SPDX SBOM attachments, and Homebrew/Docker manifest publishing.

## Included Skills
- `deterministic-builds-and-mod-timestamp` - Byte-Reproducible GoReleaser Builds & Archive Normalization
- `cosign-checksum-signing-and-spdx-sboms` - Keyless Cosign Bundles & Automated Syft SPDX SBOMs
- `multi-arch-docker-manifests-and-tap-tokens` - Multi-Arch OCI Manifests & Scoped Distribution Credentials

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0595cc46f246f322843ad73ab689c17124714161bc12efb5cb201097c83f1a87`)
- Verified `stateRoot`: `sha256-1128d7b24979d538a08a373008762e2667f077a5e755357a2d0cc8219fa50f7d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/goreleaser-reproducible-sbom-cosign-releases-pack/build.mjs
node examples/goreleaser-reproducible-sbom-cosign-releases-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
