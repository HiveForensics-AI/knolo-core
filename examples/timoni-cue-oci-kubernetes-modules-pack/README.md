# Timoni CUE-Powered Kubernetes Modules, OCI Bundle Signing & Type-Safe Rollouts Knowledge Pack

Original Apache-2.0 engineering runbook covering Timoni CUE schema validation, OCI registry module publishing with Cosign verification, and Bundle multi-module installs.

## Included Skills
- `cue-type-safe-module-schemas` - CUE Type-Safe Module Schemas & Zero-Drift Validation
- `oci-module-signing-and-cosign-verify` - OCI Module Distribution & Cosign Signature Verification
- `declarative-bundles-and-drift-checks` - Multi-Module Timoni Bundles & Server-Side Apply Diffs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a1c8c253e13b4361034e6c5eac59945a96823329156737a9cf26b1e6cb037b73`)
- Verified `stateRoot`: `sha256-c81da4140b85199b754f4e107c3ebf85fae5b682fd62fc5abb1c7e5b1bd76ff2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/timoni-cue-oci-kubernetes-modules-pack/build.mjs
node examples/timoni-cue-oci-kubernetes-modules-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
