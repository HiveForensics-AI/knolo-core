---
name: reverse-proxy-headers-and-websocket-sync
description: Configure TLS, X-Real-IP headers, and WebSocket upgrades so Vaultwarden clients sync vault changes instantly.
---
# Reverse Proxy TLS, Real-IP Rate Limiting & Live Sync

## Operational Guidance
- Forward X-Real-IP / X-Forwarded-For exclusively from trusted proxy IPs and enable IP_HEADER so Vaultwarden's built-in login rate limiter and Fail2ban ban real client IPs instead of the proxy.
- Proxy WebSocket upgrades on /notifications/hub so browser extensions and mobile apps receive instant vault sync updates without polling delays.
