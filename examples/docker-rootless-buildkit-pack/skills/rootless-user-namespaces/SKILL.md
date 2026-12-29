# Rootless Container Daemons and User Namespace Isolation

Running the container daemon as host `root` means any container runtime bug or exposed Docker socket immediately grants host root privileges.

## Host setup invariants

- Run rootless Docker (`dockerd-rootless-setuptool.sh`) or rootless Podman so both the daemon and container UID 0 map to unprivileged host UIDs via `/etc/subuid` and `/etc/subgid` (at least 65,536 subordinate IDs per user).
- Never bind-mount `/var/run/docker.sock` into an application or CI workload container: socket access is functionally equivalent to unrestricted host daemon control.
- Verify `kernel.unprivileged_userns_clone=1` and delegate cgroups v2 (`Delegate=cpu cpuset io memory pids` in systemd user slice) so rootless containers still enforce hard memory and PID quotas.

## Rootless networking and storage caveats

- Remember that rootless port forwarding (`rootlesskit` / `slirp4netns` / `pasta`) cannot bind host ports below 1024 without adjusting `net.ipv4.ip_unprivileged_port_start` or placing a reverse proxy ahead of high ports.
- Always drop into a dedicated non-root `USER` inside the container image itself (`USER 65532:65532`), even when running under a rootless daemon, to preserve defense-in-depth across clusters where user namespaces may not be enabled.
