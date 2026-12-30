---
name: ingress-ordering-and-origin-tls
description: Validate cloudflared ingress rules with explicit http_status:404 catch-alls and verified origin TLS.
---
# Strict Ingress Catch-Alls & Origin TLS Verification

## Operational Guidance
- Always terminate cloudflared ingress lists with a final service: http_status:404 catch-all rule and run cloudflared tunnel ingress validate in CI before applying config updates.
- Avoid noTLSVerify: true in production originRequest blocks; instead set originServerName and caPool so cloudflared verifies the internal origin certificate chain end to end.
