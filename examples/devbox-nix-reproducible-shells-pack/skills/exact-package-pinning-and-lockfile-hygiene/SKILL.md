---
name: exact-package-pinning-and-lockfile-hygiene
description: Pin exact package versions in devbox.json and commit devbox.lock so every developer and CI runner shares binaries.
---
# Deterministic Devbox Package Pinning & Lockfile Commits

## Operational Guidance
- Specify explicit minor or patch versions in devbox.json (for example nodejs@22.12.0, go@1.23.4) and always commit devbox.lock to Git so Nix store derivations resolve to identical binary hashes everywhere.
- Run devbox update deliberately in dedicated maintenance PRs rather than letting ad-hoc devbox add commands silently drift core compiler toolchains.
