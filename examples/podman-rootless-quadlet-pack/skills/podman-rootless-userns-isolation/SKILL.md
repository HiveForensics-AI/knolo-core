# Podman Rootless Containers & User Namespace Mapping

## Operational Rules
- Allocate non-overlapping `/etc/subuid` and `/etc/subgid` ranges of at least 65,536 IDs per service account and run `podman system migrate` after editing subordinate ranges.
- Use `--userns=keep-id` or `--userns=auto` instead of running rootful containers whenever host bind mounts require predictable non-root file ownership.
- Keep SELinux labels enforced with `:Z` (private) or `:z` (shared) volume suffixes on RHEL/Fedora hosts rather than disabling SELinux globally.
- Configure `pasta` (default in Podman 5) for rootless networking so container traffic preserves source IP fidelity with lower overhead than legacy `slirp4netns`.

## Verification Checklist
- Run `podman info --format '{{.Host.Security.Rootless}}'` and verify `true` on every non-privileged service account.
- Confirm `loginctl show-user <svc> -p Linger` reports `Linger=yes` for persistent headless rootless services.\n