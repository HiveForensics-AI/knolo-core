---
name: atomic-rollbacks-and-gc-generation-caps
description: Recover from bad kernel/network updates instantly while keeping /boot and /nix/store clean.
---
# Atomic Generation Rollbacks & Safe GC Retention

## Operational Guidance
- Use nixos-rebuild test (or deploy-rs auto-rollback magic) for risky firewall/SSH edits before running nixos-rebuild switch.
- Enable nix.gc.automatic with --delete-older-than 14d and limit boot.loader.systemd-boot.configurationLimit so /boot ESP partitions never run out of space.
