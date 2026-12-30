# Jetify Devbox Nix-Backed Reproducible Dev Shells, Lockfile Pinning & CI Parity Knowledge Pack

Original Apache-2.0 engineering runbook covering Devbox devbox.json/devbox.lock pinning, init_hook hygiene, plugin service isolation, and GitHub Actions Nix caching.

## Included Skills
- `exact-package-pinning-and-lockfile-hygiene` - Deterministic Devbox Package Pinning & Lockfile Commits
- `isolated-scripts-and-process-compose-services` - Repeatable Devbox Scripts & Isolated Local Services
- `ci-nix-store-caching-and-containers` - CI Binary Store Caching & Minimal Container Generation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ef7ee2612359965a2d0e0ca7c328b527de352d5283031706e22f6b109e549d59`)
- Verified `stateRoot`: `sha256-b2d64ae0f62667ba3e255329b2ba1e262199e71e24edad41a0419cfa9b212f4e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/devbox-nix-reproducible-shells-pack/build.mjs
node examples/devbox-nix-reproducible-shells-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
