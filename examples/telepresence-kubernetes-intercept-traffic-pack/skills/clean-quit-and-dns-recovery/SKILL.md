---
name: clean-quit-and-dns-recovery
description: Keep Telepresence local daemon DNS and virtual interfaces clean with explicit leave and quit workflows.
---
# Clean Daemon Teardown & Split-DNS Conflict Prevention

## Operational Guidance
- Run telepresence leave <name> followed by telepresence quit -s when ending a session so lingering traffic-agent sidecars and local split-DNS resolvers are cleaned up cleanly.
- Configure also-proxy and never-proxy CIDR rules explicitly in ~/.config/telepresence/config.yml when working alongside corporate WireGuard/Tailscale VPNs to avoid overlapping route tables.
