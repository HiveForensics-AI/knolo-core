---
name: ci-nix-store-caching-and-containers
description: Cache Nix store paths in CI and generate slim OCI images with devbox generate dockerfile.
---
# CI Binary Store Caching & Minimal Container Generation

## Operational Guidance
- Use Cachix or S3-backed Nix binary caches alongside the official devbox GitHub Action so CI runners hydrate devbox.lock toolchains in seconds instead of rebuilding derivations.
- Keep dev-only linters and heavy editors out of production runtime images when using devbox generate dockerfile, or separate runtime packages cleanly from dev shell tooling.
