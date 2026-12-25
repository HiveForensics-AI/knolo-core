---
name: nginx-tls-http3-reload-safety
description: Validating nginx -t before reload, bounding worker_shutdown_timeout, and configuring TLS 1.3 / HTTP3 safely.
---

# NGINX TLS 1.3, QUIC/HTTP3 & Graceful Worker Shutdowns

## Zero-Downtime Reloads
- Always run nginx -t before sending SIGHUP, and set worker_shutdown_timeout so long-lived WebSocket/SSE connections cannot strand dozens of old worker generations after repeated reloads.
- Restrict ssl_protocols to TLSv1.2 TLSv1.3, enable OCSP/session ticket rotation, and validate UDP 443 MTU sizing before advertising Alt-Svc HTTP/3.
