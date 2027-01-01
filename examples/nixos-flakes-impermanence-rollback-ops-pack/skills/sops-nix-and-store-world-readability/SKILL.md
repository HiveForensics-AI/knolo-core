---
name: sops-nix-and-store-world-readability
description: Prevent plaintext secrets from ever entering the world-readable /nix/store directory.
---
# sops-nix/agenix Secrets & /nix/store Isolation

## Operational Guidance
- Never embed raw passwords or private keys in Nix expressions; decrypt age/GPG secrets at activation time into /run/secrets tmpfs via sops-nix or agenix.
- Audit generated systemd units and environment files with EnvironmentFile=/run/secrets/... so credentials never appear in ps or nix derivations.
