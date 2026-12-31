---
name: proxy-protocol-and-stcp-private-tunnels
description: Preserve real client IPs via PROXY protocol v2 and use STCP/XTCP visitor mode for private internal services.
---
# PROXY Protocol v2 Client IPs & STCP Private Visitor Tunnels

## Operational Guidance
- Set transport.proxyProtocolVersion = 'v2' on TCP/HTTPS proxies whose backend NGINX/HAProxy listens with proxy_protocol enabled so access logs and WAF rate limits see the real remote IP.
- Expose sensitive internal admin panels and SSH daemons via type = 'stcp' with a shared secretKey rather than opening public TCP ports on the frps relay host.
