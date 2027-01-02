# ForwardedHeaders Trust Boundaries & Client IP Spoofing Prevention

## Locking Down ForwardedTrustBoundary
Traefik relies on `X-Forwarded-For` and `X-Real-IP` headers for `IPAllowList` and `RateLimit` middlewares.
- Never set `forwardedHeaders.insecure: true` on internet-facing entryPoints (`ForwardedTrustBoundary`); doing so lets any attacker spoof `X-Forwarded-For: 127.0.0.1` to bypass admin IP allowlists or evade per-IP rate limits.
- Configure `forwardedHeaders.trustedIPs` (or `proxyProtocol.trustedIPs`) strictly to your upstream cloud load balancer / CDN CIDR ranges, and set `ipStrategy.depth` to match the exact number of trusted reverse-proxy hops.
- Keep the Traefik dashboard/API (`api@internal`) disabled in production or bound exclusively to a private internal entryPoint protected by mTLS or SSO forwardAuth.\n