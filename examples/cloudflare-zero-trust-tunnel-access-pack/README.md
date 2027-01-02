# Cloudflare Tunnel (cloudflared) Zero-Trust Access, HA Connectors & JWT Verification Knowledge Pack

Zero-trust private ingress engineering for Cloudflare Tunnel HA replicas, Cloudflare Access policy enforcement, backend Cf-Access-Jwt-Assertion verification, and egress isolation.

## Included Skills
- `cloudflared-ha-tunnels-and-protocol` - Dual-Replica HA Connectors, QUIC/HTTP2 Fallback & Closing Inbound Firewall Ports
- `cloudflare-access-jwt-backend-verification` - Mandatory Cf-Access-Jwt-Assertion Verification, Aud Tag Matching & Service Tokens
- `cloudflared-ingress-rules-and-gitops` - Declarative Ingress Rules, Catch-All http_status:404 & Terraform Tunnel Management

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c5886a705e31bb9ddc39560fe3b971ecd9b9ee6a4f2263f459c5de84009200c5`)
- Verified `stateRoot`: `sha256-50371a8ead86e7461787c77a12359ed9bc65274e4a06ada93d8f11a80832cbb2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cloudflare-zero-trust-tunnel-access-pack/build.mjs
node examples/cloudflare-zero-trust-tunnel-access-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
