# Bazel Hermetic Toolchains, Remote Execution Cache & Action Digest Hygiene Knowledge Pack

Operational guardrails for deterministic Bazel builds, remote cache hit stability, and hermetic toolchain isolation.

## Included Skills
- `bazel-hermetic-toolchains-and-env` - Hermetic Toolchains, Action Env Hygiene & Host Isolation
- `bazel-remote-cache-and-bes-diagnostics` - Remote Cache Hit Debugging, Digest Diffing & Disk-Cache Limits
- `bazel-bzlmod-lockfile-and-visibility` - Bzlmod Lockfiles, Target Visibility & Build Graph Pruning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 67299ee732ac253756acb256a574d6f926a31f1ced6bf1ae0841a9fb8984d757`)
- Verified `stateRoot`: `sha256-ebffd0eb4d6ddb4a38a4ce6c8b185a74b563c2522c0985b594d90fd18742fd51`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bazel-remote-execution-hermetic-pack/build.mjs
node examples/bazel-remote-execution-hermetic-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
