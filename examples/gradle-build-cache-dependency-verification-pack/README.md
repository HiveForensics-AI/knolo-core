# Gradle Remote Build Cache, Dependency Verification SHA-256, Configuration Cache & CI Pack

Original Apache-2.0 engineering runbook covering Gradle verification-metadata.xml, remote HTTP build caching, JVM daemon sizing, and reproducible JAR builds.

## Included Skills
- `dependency-verification-and-wrapper-pins` - SHA-256 Dependency Verification & Wrapper Pinning
- `configuration-cache-and-remote-build-cache` - Configuration Cache & Remote HTTP Build Cache
- `daemon-heap-and-ephemeral-ci-tuning` - CI Daemon Lifecycle & JVM Metaspace Sizing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 87c0410c6fe7fa5c494184393291b3705e1f5c065f4178c311ee4dd94d6fd0e1`)
- Verified `stateRoot`: `sha256-3138ba8e585ece8ff8ef17f5c2d35f74cdf251d70729f355aa8661bf8c4342f3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gradle-build-cache-dependency-verification-pack/build.mjs
node examples/gradle-build-cache-dependency-verification-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
