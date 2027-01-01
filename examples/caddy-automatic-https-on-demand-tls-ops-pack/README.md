# Caddy 2 Automatic HTTPS, On-Demand TLS Ask-Gates & Distributed Storage Pack

Original Apache-2.0 engineering runbook covering Caddy on_demand_tls ask verification, Redis/S3 cert storage clustering, HTTP/3 defaults, and zero-downtime reloads.

## Included Skills
- `on-demand-tls-ask-gate-security` - On-Demand TLS Ask-Endpoint Verification & Rate Caps
- `clustered-cert-storage-and-admin-lockdown` - Shared ACME Certificate Storage & Admin API Lockdown

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2da697a4710cbaf5bb661c0d50f3ca96f781a22426116885e5acb40102bd3179`)
- Verified `stateRoot`: `sha256-bb6f0446315eec5ce874e914ec1a20170126e8041f13bde1bd56c5d6265710ef`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/caddy-automatic-https-on-demand-tls-ops-pack/build.mjs
node examples/caddy-automatic-https-on-demand-tls-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
