---
name: systemd-service-sandboxing
description: Hardening network daemons with DynamicUser, ProtectSystem=strict, NoNewPrivileges, and SystemCallFilter.
---

# systemd Least-Privilege Sandboxing & Capability Bounding

## Defense-in-Depth Directives
- Audit every production unit with `systemd-analyze security <unit>` and apply NoNewPrivileges=yes, ProtectSystem=strict, ProtectHome=yes, PrivateTmp=yes, and RestrictNamespaces=yes.
- Whitelist writable state paths explicitly with StateDirectory= / ReadWritePaths= and drop root privileges via User=/DynamicUser= plus minimal AmbientCapabilities= (e.g., CAP_NET_BIND_SERVICE only when binding < 1024).
