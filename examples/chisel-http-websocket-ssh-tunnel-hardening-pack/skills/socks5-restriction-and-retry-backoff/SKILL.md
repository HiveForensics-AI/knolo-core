---
name: socks5-restriction-and-retry-backoff
description: Disable --socks5 unless explicitly required and tune --max-retry-interval for resilient edge reconnects.
---
# Minimal Tunnel Surface & Bounded Reconnect Backoff

## Operational Guidance
- Keep --socks5 disabled on production relay servers unless explicitly required for an isolated bastion workflow, preferring explicit point-to-point local:remote port mappings.
- Configure --max-retry-interval 30s with systemd Restart=always so edge clients recover automatically from relay deploys without hammering the server during outages.
