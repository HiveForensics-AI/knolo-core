---
name: jvb-udp-ice-and-coturn-tls-fallback
description: Deliver crisp WebRTC calls across corporate firewalls and strict symmetric NATs.
---
# JVB UDP/10000 Media Path & Coturn TCP/443 Fallback

## Operational Guidance
- Expose Jitsi Videobridge (JVB) directly on UDP/10000 with explicit JVB_ADVERTISE_IPS (public IP) and reserve Coturn on TCP/443 with TLS strictly as a fallback relay.
- Configure shared TURN_CREDENTIALS static-auth-secret between Prosody and Coturn so ephemeral HMAC TURN credentials rotate automatically.
