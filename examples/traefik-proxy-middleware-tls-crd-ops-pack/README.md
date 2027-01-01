# Traefik Proxy IngressRoute CRDs, Middleware Chains & ACME DNS-01 Pack

Original Apache-2.0 engineering runbook covering Traefik Kubernetes IngressRoute CRDs, middleware ordering, ServersTransport mTLS, and access-log JSON filtering.

## Included Skills
- `ingressroute-middlewares-and-headers` - Ordered Middleware Chains & Security Header Enforcement
- `serverstransport-and-graceful-lifecycle` - ServersTransport Timeout Tuning & Lifecycle Grace Periods

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: cff38a0a46009b26ea7e7a6ca2804afa0e97f901835322f329678a9883947368`)
- Verified `stateRoot`: `sha256-4a140722467a9381058b1c59d1a157aa73b6bda561bc68ddcae8c9a9d875dcd3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/traefik-proxy-middleware-tls-crd-ops-pack/build.mjs
node examples/traefik-proxy-middleware-tls-crd-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
