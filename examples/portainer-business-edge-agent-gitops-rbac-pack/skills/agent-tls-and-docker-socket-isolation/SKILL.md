---
name: agent-tls-and-docker-socket-isolation
description: Manage remote Docker/Swarm/Kubernetes hosts without exposing unauthenticated TCP/2375 sockets.
---
# Portainer Agent mTLS & Remote Docker Socket Isolation

## Operational Guidance
- Always connect remote Docker hosts via the Portainer Agent (with AGENT_SECRET and TLS) over a private VPN/VLAN rather than binding dockerd on unencrypted TCP/2375.
- Lock down Portainer Server UI behind HTTPS + OIDC/SSO with MFA enabled and disable direct public internet exposure to port 9443.
