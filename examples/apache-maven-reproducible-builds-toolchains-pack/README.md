# Apache Maven Reproducible Builds, Toolchains, Enforcer Rules & Dependency Lock Hygiene Pack

Original Apache-2.0 engineering runbook covering Maven project.build.outputTimestamp reproducibility, maven-enforcer-plugin convergence, parallel builds, and repository mirrors.

## Included Skills
- `reproducible-builds-and-wrapper-pins` - Reproducible Output Timestamps & Maven Wrapper
- `enforcer-plugin-and-dependency-convergence` - maven-enforcer-plugin & Dependency Convergence
- `ci-batch-mode-and-build-cache-extension` - Batch Mode CI, Parallel Threads & Build Cache Extension

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ab9ca9c1270806f2619dbb95f710c1e60fd454cdba1b4137ca96aad077140b7f`)
- Verified `stateRoot`: `sha256-40de04ca926b159a3802124cf01c29a0d84c9f9f95f0e4e94a666c23faf53f8c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-maven-reproducible-builds-toolchains-pack/build.mjs
node examples/apache-maven-reproducible-builds-toolchains-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
