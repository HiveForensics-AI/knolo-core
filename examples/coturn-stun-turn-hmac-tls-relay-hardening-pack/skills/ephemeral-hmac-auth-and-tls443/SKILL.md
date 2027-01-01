---
name: ephemeral-hmac-auth-and-tls443
description: Eliminate static TURN passwords and traverse restrictive enterprise proxies reliably.
---
# Ephemeral HMAC REST Auth & TURN-over-TLS on Port 443

## Operational Guidance
- Use use-auth-secret with a high-entropy static-auth-secret shared with the signaling server to issue short-lived (e.g., 12-24h) HMAC-SHA1 TURN credentials.
- Bind tls-listening-port=443 with fullchain ACME certs (min-port/max-port relay range open on UDP) and disable SSLv3/TLSv1.0/TLSv1.1.
