---
name: rootless-mode-and-runtime-least-privilege
description: Prevent container breakouts from escalating to host root.
---
# Rootless Docker, --read-only Rootfs & Cap-Drop ALL

## Operational Guidance
- Run Docker in rootless mode (dockerd-rootless-setuptool.sh) or enable userns-remap on shared hosts, and launch containers with --cap-drop=ALL --security-opt=no-new-privileges:true --read-only.
- Mount writable scratch directories via size-bounded --tmpfs /tmp:rw,noexec,nosuid,size=128m and set explicit --pids-limit and --memory limits.
