---
name: readonly-mounts-and-port-forwarding-hygiene
description: Keep Lima host home mounts read-only except explicit workspace paths and scope portForwards cleanly.
---
# Least-Privilege Host Mounts & Scoped Port Forwarding

## Operational Guidance
- Keep the host home directory mounted writable: false in lima.yaml and grant writable: true strictly to explicit project directories (for example ~/workspace) so a compromised container build script cannot modify host SSH keys or shell profiles.
- Disable blanket automatic host-port forwarding on shared/untrusted VMs or bind forwarded ports strictly to 127.0.0.1 rather than 0.0.0.0 so local dev databases are never exposed on office Wi-Fi.
