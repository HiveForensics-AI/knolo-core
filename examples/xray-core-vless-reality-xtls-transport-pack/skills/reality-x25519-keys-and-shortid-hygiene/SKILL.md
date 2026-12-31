---
name: reality-x25519-keys-and-shortid-hygiene
description: Generate dedicated X25519 Reality keypairs and per-client UUIDs/shortIds with clean SNI target selection.
---
# Reality X25519 Key Hygiene & Per-Client Identity Scoping

## Operational Guidance
- Generate unique X25519 keypairs via xray x25519 and assign distinct client UUIDs + shortIds so individual devices can be audited or revoked without re-provisioning every peer.
- Choose a nearby TLS 1.3 + H2 + X25519 destination target for Reality dest/serverNames with low RTT from the server, never reusing arbitrary misconfigured hosts.
