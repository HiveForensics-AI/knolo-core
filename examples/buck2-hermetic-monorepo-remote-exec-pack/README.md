# Meta Buck2 Hermetic Monorepo Builds, Remote Execution Caching & Starlark Rule Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering Buck2 Starlark toolchain isolation, content-addressed RE caching, dynamic dependencies, and CI build-graph diagnostics.

## Included Skills
- `hermetic-toolchains-and-action-digests` - Hermetic Toolchain Pinning & Deterministic Action Digests
- `remote-execution-and-cas-tuning` - Remote Execution Action Cache & Lazy Artifact Materialization
- `bxl-graph-queries-and-target-determinator` - BXL Affected-Target Selection & Build-Graph Profiling

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: adcedeff021ae0a6de6cb55de15f81dd3be61b888c6eb9565ea619a5f0765a2f`)
- Verified `stateRoot`: `sha256-76ca6eac6b905453067abfe1a07efa6d94cfdac67345a8c68a59487a976c279a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/buck2-hermetic-monorepo-remote-exec-pack/build.mjs
node examples/buck2-hermetic-monorepo-remote-exec-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
