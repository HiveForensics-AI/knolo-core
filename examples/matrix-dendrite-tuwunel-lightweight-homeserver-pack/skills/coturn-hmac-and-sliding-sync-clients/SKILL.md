---
name: coturn-hmac-and-sliding-sync-clients
description: Configure time-limited coturn credentials and reverse-proxy HTTP/2 timeouts for Element X / Sliding Sync.
---
# Hardened Coturn Relays & Native Sliding Sync Readiness

## Operational Guidance
- Enable native Simplified Sliding Sync (MSC4186) support in Tuwunel/Conduwuit and configure Caddy/NGINX with generous proxy_read_timeout values for long-polling /sync requests.
- Secure WebRTC calls with coturn turn_secret HMAC tokens and deny RFC1918 peer ranges on the TURN relay.
