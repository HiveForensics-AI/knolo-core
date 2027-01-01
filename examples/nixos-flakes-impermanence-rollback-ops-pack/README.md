# NixOS Declarative Flakes, Binary Caches, Atomic Rollbacks & Impermanence Hardening Pack

Original Apache-2.0 engineering runbook covering NixOS flake.lock pinning, Attic/Cachix binary caches, remote deploy-rs/nixos-rebuild rollbacks, and sops-nix secrets.

## Included Skills
- `flakes-lock-pinning-and-binary-caches` - Flake Lock Pinning & Private Binary Cache Hygiene
- `sops-nix-and-store-world-readability` - sops-nix/agenix Secrets & /nix/store Isolation
- `atomic-rollbacks-and-gc-generation-caps` - Atomic Generation Rollbacks & Safe GC Retention

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c30b6b47fbdaf537dff6ca82d974cbb5c8b3c4ccc9d5b2edf8dde484be34edf4`)
- Verified `stateRoot`: `sha256-d32878d43b6022cbd7ad79835416e8ab8ce51e886a72594583fcfdb5dec9dccc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nixos-flakes-impermanence-rollback-ops-pack/build.mjs
node examples/nixos-flakes-impermanence-rollback-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
