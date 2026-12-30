---
name: jwt-connection-and-channel-permissions
description: Authenticate Centrifugo connections via short-lived JWTs and enforce namespace channel authorization cleanly.
---
# Short-Lived Connection JWTs & Channel Namespace Isolation

## Operational Guidance
- Separate public broadcast namespaces from private user-scoped namespaces (personal:#<userId>) using Centrifugo built-in user-limited channels or subscription JWTs so clients can never subscribe to another user's events.
- Keep Centrifugo Server HTTP/gRPC API keys strictly internal (never exposed through public ingress) and use unidirectional transports (SSE/WebSocket) for read-only live feeds.
