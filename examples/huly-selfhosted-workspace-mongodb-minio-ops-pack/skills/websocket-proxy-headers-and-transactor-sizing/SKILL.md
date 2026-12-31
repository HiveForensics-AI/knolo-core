---
name: websocket-proxy-headers-and-transactor-sizing
description: Configure reverse proxy WebSocket upgrades and generous timeouts for Huly Transactor and Collaborator services.
---
# Reverse Proxy WebSockets & Transactor Memory Sizing

## Operational Guidance
- Ensure NGINX/Caddy/Traefik forwards HTTP/1.1 Upgrade and Connection headers cleanly to Huly's front/transactor/collaborator endpoints with extended read timeouts so live CRDT document editing never disconnects.
- Provision sufficient host RAM (8-16 GB minimum for full stack including Elastic/OpenSearch, Redpanda, and Transactor) and pin JVM/Node heap ceilings explicitly so OOM kills do not corrupt in-flight indexing.
