---
name: ephemeral-clones-and-btrfs-overlays
description: Spin up disposable test environments from read-only base images in milliseconds.
---
# Ephemeral Runs & Copy-on-Write Golden Image Clones

## Operational Guidance
- Keep golden OS trees read-only via machinectl read-only <base> true and launch CI/staging instances with machinectl clone or systemd-nspawn --ephemeral.
- Monitor /var/lib/machines quota usage with machinectl set-limit and prune unused images via machinectl clean.
