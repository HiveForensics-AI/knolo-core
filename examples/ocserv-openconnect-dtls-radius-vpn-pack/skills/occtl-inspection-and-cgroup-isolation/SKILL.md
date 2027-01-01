---
name: occtl-inspection-and-cgroup-isolation
description: Audit active sessions, revoke compromised users immediately, and isolate worker processes.
---
# occtl Live Session Operations & Worker Isolation

## Operational Guidance
- Enable isolate-workers = true and run ocserv under seccomp with a dedicated unprivileged user so each VPN session stays memory-isolated.
- Use occtl -j show users and occtl disconnect user in incident response scripts to terminate stolen sessions without restarting the daemon.
