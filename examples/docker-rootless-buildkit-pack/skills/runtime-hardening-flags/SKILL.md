# Runtime Container Hardening Flags

Even a clean distroless image should execute inside a tight kernel sandbox at container start.

## Mandatory runtime security options

- Pass `--read-only` to mount the container root filesystem read-only, mounting explicit bounded `tmpfs` volumes solely for required scratch directories (`--tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m`).
- Pass `--cap-drop=ALL` and add back strictly audited capabilities only when required (for example `--cap-add=NET_BIND_SERVICE` only if binding low ports directly).
- Pass `--security-opt=no-new-privileges:true` to block privilege elevation via setuid binaries or file capabilities, and keep the default (or custom tight) seccomp profile enabled — never use `--privileged`, `--pid=host`, `--network=host`, or `seccomp=unconfined` for ordinary services.
- Set hard `--pids-limit`, `--memory`, `--memory-swap`, and `--cpus` ceilings on every container so fork bombs or memory leaks cannot starve co-located workloads.
