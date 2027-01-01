# Cloudflare Tunnel (cloudflared) HA Connectors, WAF Rules & Origin Isolation Pack

Original Apache-2.0 engineering runbook covering cloudflared multi-replica QUIC tunnels, zero-inbound-port origin firewalls, WAF custom rules, and mTLS Authenticated Origin Pulls.

## Included Skills
- `ha-cloudflared-and-origin-lockdown` - Multi-Replica cloudflared Tunnels & Zero-Inbound-Port Firewalls
- `waf-rate-limits-and-access-jwt-validation` - Edge WAF Rate-Limiting & Origin Access JWT Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ce4af7c43d992fac8fd2a1c456d54a16476c28856f3fd32228c9d451a488b22f`)
- Verified `stateRoot`: `sha256-3c7e57055dc68f4bfc52eea28031137d26357a273f44bd5b784e187728e51318`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cloudflare-tunnel-zero-trust-waf-rate-limit-pack/build.mjs
node examples/cloudflare-tunnel-zero-trust-waf-rate-limit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
