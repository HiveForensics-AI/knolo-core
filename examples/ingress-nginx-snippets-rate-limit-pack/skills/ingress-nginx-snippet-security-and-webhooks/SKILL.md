---
name: ingress-nginx-snippet-security-and-webhooks
description: Prevent cluster-wide secret exfiltration and NGINX config-injection CVEs in Ingress-NGINX by keeping allow-snippet-annotations=false and admission webhooks active.
---
# Ingress-NGINX Config-Injection Defense

## Security Invariants
- Keep `allow-snippet-annotations: "false"` (default) in multi-tenant `ingress-nginx` clusters—enabling `configuration-snippet` / `server-snippet` lets any developer with Ingress write permission inject arbitrary Lua/NGINX directives and read the controller's ServiceAccount token (CVE-2021-25742 / CVE-2025-1974 class).
- Always keep the `ingress-nginx-admission` ValidatingWebhookConfiguration active and network-isolated strictly to the Kubernetes API server so malformed Ingress objects are rejected before breaking reloads for all tenants.
- Pin `annotations-risk-level` conservatively and prefer explicit safe annotations (`proxy-body-size`, `limit-rps`) or migrate long-term to Gateway API.
