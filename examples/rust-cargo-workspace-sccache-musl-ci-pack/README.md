# Rust Cargo Workspace Dependency Unification, sccache, cargo-deny & Release Pack

Original Apache-2.0 engineering runbook covering Cargo workspace.dependencies, cargo-nextest, cargo-deny/audit supply-chain checks, sccache, and LTO release profiles.

## Included Skills
- `workspace-unification-and-supply-chain-gates` - Workspace Dependency Unification & cargo-deny/audit CI Gates
- `sccache-nextest-and-release-profiles` - sccache/mold Fast Builds, cargo-nextest & Thin-LTO Profiles

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ecc019214e0316df539bec506664d09546c5654b5454dedd5c218d428cb0e248`)
- Verified `stateRoot`: `sha256-0685b59b70a247501430ef4a7c52cf9cb2d9aca2abefe4dcf2e0c30d28bbe11d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/rust-cargo-workspace-sccache-musl-ci-pack/build.mjs
node examples/rust-cargo-workspace-sccache-musl-ci-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
