# Docker Engine Rootless Mode, BuildKit Secret Mounts, Userns-Remap & Daemon Hardening Pack

Original Apache-2.0 engineering runbook covering Rootless Docker daemon setup, BuildKit --mount=type=secret hygiene, read-only rootfs, and log-driver rotation.

## Included Skills
- `buildkit-secrets-and-multistage-distroless` - BuildKit Secret Mounts & Minimal Distroless Images
- `rootless-mode-and-runtime-least-privilege` - Rootless Docker, --read-only Rootfs & Cap-Drop ALL
- `daemon-json-log-rotation-and-live-restore` - daemon.json Log Rotation & Live-Restore Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 00917a4a097f6014f3ba1d320a0697f377d7c49c6cd3b8ff2f2e10d87b48f92a`)
- Verified `stateRoot`: `sha256-0e7bc8a1bb3f2ec4a73f0a33c751518bb4921c4ac4332331d161273572aff72a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/docker-rootless-seccomp-buildkit-hardening-pack/build.mjs
node examples/docker-rootless-seccomp-buildkit-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
