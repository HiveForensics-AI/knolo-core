# Podman Auto-Update Rollbacks & Storage Pruning

## Operational Rules
- Enable `AutoUpdate=registry` only on containers with strict `HealthCmd` checks so Podman automatically rolls back to the previous known-good image if the updated container fails health verification.
- Schedule `podman system prune --filter until=168h` on a bounded timer while avoiding bare `--volumes` flags that could wipe unnamed persistent volumes.
- Keep container storage on native overlayfs (`storage.conf` `driver = "overlay"`) rather than `fuse-overlayfs` on Linux kernels >= 5.13 for significantly better I/O throughput.
- Enable `podman-auto-update.timer` only in maintenance windows or pin production tags to controlled release channels.

## Verification Checklist
- Test `podman auto-update --dry-run` to verify candidate image updates and rollback metadata before enabling timers.
- Confirm `podman system df` reports stable disk usage across consecutive update cycles.\n