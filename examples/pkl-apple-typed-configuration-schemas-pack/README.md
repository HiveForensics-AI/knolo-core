# Apple Pkl Type-Safe Configuration Language, Package Pinning & Multi-Format Export Knowledge Pack

Original Apache-2.0 engineering runbook covering Pkl typed configuration modules, constraint validation, PklProject.deps.json lockfiles, and JSON/YAML/Go/Java codegen.

## Included Skills
- `typed-classes-and-runtime-constraints` - Pkl Type Constraints & Invariant-Driven Configuration
- `pklproject-lockfiles-and-sandboxed-eval` - Pinned PklProject Dependencies & Sandboxed CI Evaluation
- `pkl-test-and-typed-codegen-bindings` - Automated pkl test Suites & Strongly-Typed Codegen

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e949b66afc524fc6db859dc284a3007c0bddca6c4bd4238a5e7589f8984cb73d`)
- Verified `stateRoot`: `sha256-806f0e99f3b3638a3fd86c1db54f088e60649c900dd50e28feac1901a3a55cd2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pkl-apple-typed-configuration-schemas-pack/build.mjs
node examples/pkl-apple-typed-configuration-schemas-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
