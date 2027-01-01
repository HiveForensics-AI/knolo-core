---
name: private-users-and-capability-drop
description: Isolate OS containers from host UID 0 and restrict kernel capabilities via .nspawn drop-ins.
---
# Private User Namespaces & Capability Bounding in systemd-nspawn

## Operational Guidance
- Enable PrivateUsers=pick with PrivateUsersChown=yes (or idmapped mounts on modern Linux kernels) in /etc/systemd/nspawn/<machine>.nspawn so container root maps to an unprivileged host UID range.
- Drop unneeded capabilities via Capability= and keep SystemCallFilter=@system-service applied on systemd-nspawn@.service units.
