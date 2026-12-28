---
name: ingress-nginx-keepalive-timeouts-and-buffers
description: Eliminate upstream 502s and TCP port exhaustion in Ingress-NGINX by tuning upstream-keepalive-connections, proxy-buffer-size, and trusted proxy CIDRs.
---
# Upstream Performance & Real-IP Accuracy

## Proxy Tuning
- Configure `upstream-keepalive-connections: "100"`, `upstream-keepalive-timeout: "55"` (shorter than backend idle timeout, e.g. 60s), and `upstream-keepalive-requests: "10000"` in the Ingress-NGINX ConfigMap to reuse backend TCP connections cleanly.
- Set `use-forwarded-headers: "true"` together with strict `proxy-real-ip-cidr` restricted to your actual ALB/Cloudflare/NLB CIDR blocks so clients cannot spoof `X-Forwarded-For` to bypass IP allowlists or rate limits.
- Raise `proxy-buffer-size: "16k"` if large OIDC/JWT `Set-Cookie` headers trigger `502 upstream sent too big header`.
