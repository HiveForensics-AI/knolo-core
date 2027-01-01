# Squid Egress Allowlist Proxy, SNI Filtering, Cache Isolation & Audit Logging Pack

Original Apache-2.0 engineering runbook covering Squid SSL-Bump peek/splice SNI allowlists, SSRF private-CIDR denial, worker SMP scaling, and structured access logs.

## Included Skills
- `sni-allowlist-and-ssrf-cidr-blocking` - SNI Domain Allowlisting & Internal CIDR SSRF Blocking
- `structured-egress-audit-and-ha-pools` - Structured Egress Audit Logs & High-Availability Proxy Pools

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2d3c081ebf7324842b1ddabe5282a5f794f080554e088c135b44cab02cec8cfa`)
- Verified `stateRoot`: `sha256-19033c2b569d1b96b6238461180e56042882b0063df3a1ec1fcf5c8a36f7796d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/squid-mitm-egress-allowlist-proxy-ops-pack/build.mjs
node examples/squid-mitm-egress-allowlist-proxy-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
