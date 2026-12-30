---
name: redis-routing-and-short-lived-jwt-grants
description: Back multi-node LiveKit clusters with HA Redis and issue least-privilege short-lived room join JWTs.
---
# Multi-Node Redis Routing & Scoped Participant JWT Grants

## Operational Guidance
- Connect horizontally scaled LiveKit SFU nodes to HA Redis (or Redis Cluster) so room placement, webhooks, and participant signaling balance cleanly across regions without sticky WebSocket affinity traps.
- Mint short-lived LiveKit participant JWTs (e.g. 5-15m join TTL) on your backend with minimal VideoGrant flags (canPublish, canSubscribe, room scoped strictly to one room) and rotate API key/secret pairs cleanly.
