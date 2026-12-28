---
name: cloudflared-ingress-rules-and-gitops
description: Keep Cloudflare Tunnel routing predictable and auditable using Terraform-managed remotely configured tunnels, TLS verification, and explicit 404 catch-alls.
---
# Declarative Tunnel Routing & IaC

## Routing Hygiene
- Manage Tunnels, DNS CNAME routes, and Access Applications declaratively in Terraform so ingress changes go through PR review.
- Always keep TLS verification enabled (`noTLSVerify: false`) with explicit `originServerName` when forwarding to internal HTTPS origins, and end ingress lists with a catch-all `service: http_status:404`.
- Separate `prod` and `staging` tunnels with isolated service accounts so a staging connector can never reach production private CIDRs.
