# Cloud Native Buildpacks (CNB) Reproducible OCI Builds, OS Base Rebasing & SBOM Layers Knowledge Pack

Original Apache-2.0 engineering runbook covering CNB pack CLI pinned builders, instant OS vulnerability patching via pack rebase, layer cache reuse, and built-in SBOMs.

## Included Skills
- `pinned-builders-and-project-toml` - Pinned CNB Builders & Declarative project.toml Hygiene
- `zero-rebuild-os-patching-with-pack-rebase` - Instant OS CVE Remediation via CNB pack rebase
- `cache-images-and-built-in-sbom-extraction` - Registry Cache Images & Native Buildpack SBOM Export

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e6816e7b0636d4d0f601d429001621c3a35d0e7015224db2f2d907bf8bd50fbc`)
- Verified `stateRoot`: `sha256-4399ab7098faf74ef8e327d6842101114d655c1ad26aa6a3b06633e19e0c0d49`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/buildpacks-cnb-oci-rebasing-pack/build.mjs
node examples/buildpacks-cnb-oci-rebasing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
