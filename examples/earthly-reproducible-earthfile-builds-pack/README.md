# Earthly Reproducible Containerized Earthfile Builds, BuildKit Remote Caching & CI Parity Knowledge Pack

Original Apache-2.0 engineering runbook covering Earthly Earthfile target composition, BuildKit layer/mount caches, secret mounting, and multi-arch artifact exports.

## Included Skills
- `modular-earthfile-targets-and-dag` - Modular Earthfile Target Graphs & Local/CI Parity
- `cache-mounts-and-secret-hygiene` - BuildKit Cache Mounts & Zero-Leak Secret Injection
- `remote-cache-and-multiarch-push-gates` - Remote BuildKit Caching & Multi-Arch Push Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6b1eba8b14345d35fa60f59478e9fdbfc0acf642f16b8d774a290c3ff2851fb9`)
- Verified `stateRoot`: `sha256-acd5d52f2d2d9d835565b6b7f955180ee50633eeb35a99c071fdbd54762c0d7d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/earthly-reproducible-earthfile-builds-pack/build.mjs
node examples/earthly-reproducible-earthfile-builds-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
