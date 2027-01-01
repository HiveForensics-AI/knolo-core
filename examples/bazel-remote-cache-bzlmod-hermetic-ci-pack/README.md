# Bazel Hermetic Builds, Bzlmod Lockfiles, Remote Build Cache & RBE Sandboxing Pack

Original Apache-2.0 engineering runbook covering Bazel Bzlmod MODULE.bazel.lock, remote gRPC/HTTP build caches, hermetic C++/Python toolchains, and profile tuning.

## Included Skills
- `bzlmod-lockfile-and-hermetic-toolchains` - Bzlmod MODULE.bazel.lock & Hermetic Toolchains
- `remote-cache-read-write-isolation` - Remote Build Cache Read/Write Isolation & Digest Hygiene
- `build-profile-and-action-env-stability` - JSON Build Profiling & Stable --action_env Discipline

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e3f10db58d3a123f065a0b08ac8b3a2cf6a70f3fa0c4a8c06b058b23d4ef053d`)
- Verified `stateRoot`: `sha256-b31496d25ad1a03788e194192a0345d6e13f1e0a1a793396d35c859cbbb1748d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bazel-remote-cache-bzlmod-hermetic-ci-pack/build.mjs
node examples/bazel-remote-cache-bzlmod-hermetic-ci-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
