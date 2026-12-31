---
name: private-discovery-relays-and-gui-hardening
description: Disable global relays for sensitive corporate sync meshes and protect the Syncthing REST/GUI API.
---
# Private Discovery/Relay Topology & GUI/API Lockdown

## Operational Guidance
- For internal infrastructure meshes, disable global discovery and public relays (globalAnnounceEnabled=false, relaysEnabled=false) and specify static QUIC/TCP peer addresses over WireGuard/Tailscale.
- Keep the Syncthing GUI bound to 127.0.0.1:8384 with TLS and a strong password/API key, monitoring /rest/system/error and /rest/db/completion from Prometheus.
