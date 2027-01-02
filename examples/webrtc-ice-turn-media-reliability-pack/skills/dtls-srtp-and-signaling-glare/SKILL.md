---
name: dtls-srtp-and-signaling-glare
description: Prevent SDP offer collisions with Perfect Negotiation and isolate DTLS handshake failures.
---
# DTLS-SRTP Handshake Hardening & Perfect Negotiation Glare Control

## Signaling State Hygiene
- Implement the W3C Perfect Negotiation pattern with deterministic polite/impolite roles so simultaneous `createOffer()` glare resolves cleanly via `setLocalDescription({ type: 'rollback' })`.
- Pin DTLS certificate fingerprints in authenticated signaling messages over WSS and reject unauthenticated SDP m-line injections.
