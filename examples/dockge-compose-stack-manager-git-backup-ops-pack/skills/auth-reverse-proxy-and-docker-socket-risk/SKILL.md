---
name: auth-reverse-proxy-and-docker-socket-risk
description: Protect Dockge privileged Docker socket access from internet exposure.
---
# Strict Reverse-Proxy Access Control & Socket Security

## Operational Guidance
- Never expose Dockge port 5001 directly to the public internet; place it behind a Tailscale/WireGuard VPN or Authentik/Authelia SSO reverse proxy with MFA, since Docker socket access equals root on the host.
- Connect secondary Docker hosts via Dockge Agents over private VPN/TLS rather than exposing raw TCP dockerd ports.
