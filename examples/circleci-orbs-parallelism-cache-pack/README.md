# CircleCI Test Splitting Parallelism, Immutable Cache Keys & OIDC Context Guards Knowledge Pack

CircleCI pipeline engineering for timing-based test splitting, immutable checksum cache keys, restricted security contexts, and version-pinned orbs.

## Included Skills
- `circleci-test-splitting-and-parallelism` - Timing-Based Test Splitting, store_test_results & Rerun-Failed-Tests
- `circleci-immutable-caches-and-workspaces` - Immutable checksum Cache Keys, Workspaces vs Caches & Docker Layer Caching
- `circleci-oidc-contexts-and-pinned-orbs` - OIDC v2 Tokens, Security-Group Contexts & Exact SemVer Orb Pinning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0f9369edfe2109628a6fde02c4bbaa507f88768d3d7a59a524206b3dad8b193b`)
- Verified `stateRoot`: `sha256-17fa62a75db22d06d8c820cfaf9529ef8369738bc5da99a2895d644ecfca31e7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/circleci-orbs-parallelism-cache-pack/build.mjs
node examples/circleci-orbs-parallelism-cache-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
