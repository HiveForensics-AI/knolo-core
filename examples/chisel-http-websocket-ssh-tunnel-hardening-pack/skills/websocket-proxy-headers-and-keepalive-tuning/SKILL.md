---
name: websocket-proxy-headers-and-keepalive-tuning
description: Configure NGINX/Cloudflare WebSocket timeouts and Chisel --keepalive intervals to prevent idle tunnel drops.
---
# WebSocket Reverse Proxy Timeouts & Keepalive Stability

## Operational Guidance
- Pass --keepalive 25s on chisel client and raise proxy_read_timeout / proxy_send_timeout on upstream NGINX or CDN WebSocket routes so long-lived database or SSH tunnels stay open across idle periods.
- Always run Chisel behind HTTPS TLS (--tls-domain or upstream TLS terminator) so credentials and WebSocket upgrade metadata traverse encrypted channels.
