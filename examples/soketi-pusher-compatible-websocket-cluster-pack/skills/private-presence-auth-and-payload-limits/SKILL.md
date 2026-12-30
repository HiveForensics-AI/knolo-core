---
name: private-presence-auth-and-payload-limits
description: Enforce HMAC private/presence channel auth and cap Soketi max_event_payload_in_kb and connection quotas.
---
# Strict Private/Presence Channel Auth & Payload Size Guardrails

## Operational Guidance
- Use private-* and presence-* channels signed by your backend app secret for every authenticated user feed, never broadcasting sensitive customer state on unauthenticated public channels.
- Enforce per-app Soketi ceilings (maxConnections, maxBackendEventsPerSec, maxClientEventsPerSec, maxEventPayloadInKb, enableClientMessages=false unless strictly required) so noisy clients cannot flood Redis pub/sub.
