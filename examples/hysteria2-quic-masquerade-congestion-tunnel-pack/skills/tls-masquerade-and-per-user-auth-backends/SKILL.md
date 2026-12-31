---
name: tls-masquerade-and-per-user-auth-backends
description: Pair Hysteria 2 with valid ACME/custom TLS certificates, realistic HTTP/3 masquerade, and userpass/HTTP auth.
---
# TLS Certificate Hygiene, Masquerade & Per-User Auth

## Operational Guidance
- Configure Hysteria 2 with valid TLS certificates (ACME or Certbot-managed) and a realistic masquerade reverse-proxy or static site on matching TCP/UDP 443 so unauthenticated probes receive normal HTTP responses.
- Use auth.type: userpass or an authenticated local HTTP auth endpoint instead of a single shared password so per-user access and traffic accounting can be revoked cleanly.
