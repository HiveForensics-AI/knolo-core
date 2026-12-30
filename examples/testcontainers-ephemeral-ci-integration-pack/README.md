# Testcontainers Ephemeral Integration Testing, Ryuk Reaper Hygiene & Parallel CI Caching Knowledge Pack

Original Apache-2.0 engineering runbook covering Testcontainers pinned image digests, dynamic port binding, Ryuk leak cleanup, and reusable container speedups in CI.

## Included Skills
- `pinned-images-and-explicit-wait-strategies` - Deterministic Image Pinning & Readiness Wait Strategies
- `dynamic-ports-and-parallel-isolation` - Dynamic Port Mapping & Parallel Suite Isolation
- `ryuk-reaper-and-rootless-ci-runners` - Ryuk Leak Cleanup & Pull-Through Registry Caching in CI

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f7da669275dfef2fe56c96ebcb13305446a850f21b5fb90bce135f3df0a909db`)
- Verified `stateRoot`: `sha256-8d3cf6c2d451ee4f06ed6a90a2a9dbf0db46e7fe754a26949451654dce16b26a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/testcontainers-ephemeral-ci-integration-pack/build.mjs
node examples/testcontainers-ephemeral-ci-integration-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
