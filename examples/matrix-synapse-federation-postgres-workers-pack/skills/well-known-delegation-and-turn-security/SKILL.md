---
name: well-known-delegation-and-turn-security
description: Serve valid .well-known/matrix delegation with CORS headers and secure coturn shared-secret credentials.
---
# Well-Known Delegation, Federation TLS & Coturn Hardening

## Operational Guidance
- Publish /.well-known/matrix/server and /.well-known/matrix/client with Access-Control-Allow-Origin: * and valid TLS chains, verifying federation reachability via the Matrix Federation Tester.
- Lock down coturn with time-limited turn_shared_secret HMAC credentials and explicit denied-peer-ip blocks for RFC1918/loopback ranges to prevent SSRF via WebRTC relays.
