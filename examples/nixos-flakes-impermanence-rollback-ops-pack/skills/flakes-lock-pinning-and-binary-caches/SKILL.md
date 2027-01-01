---
name: flakes-lock-pinning-and-binary-caches
description: Guarantee bit-reproducible NixOS builds and avoid compiling heavy packages on production servers.
---
# Flake Lock Pinning & Private Binary Cache Hygiene

## Operational Guidance
- Commit flake.lock in Git and build NixOS system closures in CI pushing signed NARs to a private Attic or Cachix binary cache with trusted-public-keys pinned on target hosts.
- Run nix flake check and nixos-rebuild build --flake before pushing configurations to production.
