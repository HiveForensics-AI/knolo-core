---
name: identity-backup-and-managed-route-hygiene
description: Protect ZeroTier identity.secret files and prevent managed-route CIDR collisions with local corporate LANs.
---
# Node Identity Protection & Non-Overlapping Managed Routes

## Operational Guidance
- Restrict /var/lib/zerotier-one/identity.secret to root (0600) and never bake a pre-generated identity.secret into golden VM or container images, which causes colliding node IDs across clones.
- Allocate a dedicated non-overlapping RFC1918 or CGNAT (100.64.0.0/10) subnet for ZeroTier managed routes and disable allowDefault unless intentionally routing full-tunnel egress traffic.
