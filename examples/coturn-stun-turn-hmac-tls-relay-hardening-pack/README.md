# Coturn STUN/TURN WebRTC Relay, Ephemeral HMAC Auth, TLS/443 & SSRF Peer Blocking Pack

Original Apache-2.0 engineering runbook covering Coturn use-auth-secret HMAC tokens, denied-peer-ip SSRF lockdown, relay port sizing, and Prometheus metrics.

## Included Skills
- `ephemeral-hmac-auth-and-tls443` - Ephemeral HMAC REST Auth & TURN-over-TLS on Port 443
- `denied-peer-ip-ssrf-hardening` - Strict denied-peer-ip Rules to Block SSRF Pivoting
- `quotas-bps-and-prometheus-metrics` - Per-User Allocation Quotas & Prometheus Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5889bd92133d03a72111cfeec6747880a298a33cce9ac818a2b35cc6738f9388`)
- Verified `stateRoot`: `sha256-c0f309f2202b209a8594fc202c92c3e7606efe47e4b7571e265366ee1efca216`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/coturn-stun-turn-hmac-tls-relay-hardening-pack/build.mjs
node examples/coturn-stun-turn-hmac-tls-relay-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
