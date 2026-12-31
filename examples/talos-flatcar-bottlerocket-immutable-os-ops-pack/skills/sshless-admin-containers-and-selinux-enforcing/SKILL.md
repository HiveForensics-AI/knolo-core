---
name: sshless-admin-containers-and-selinux-enforcing
description: Keep SSH disabled by default on immutable container hosts and audit Bottlerocket control/admin container usage.
---
# SSH-Less Host Operations & SELinux Enforcing Posture

## Operational Guidance
- Disable Bottlerocket's admin container (settings.host-containers.admin.enabled=false) in steady-state production and enable it ephemerally via AWS SSM / control container only during break-glass kernel debugging.
- Keep SELinux enforcing mode active on Bottlerocket and restrict privileged DaemonSets to explicit minimal capabilities (e.g., CAP_BPF/CAP_PERFMON for eBPF agents) instead of privileged: true.
