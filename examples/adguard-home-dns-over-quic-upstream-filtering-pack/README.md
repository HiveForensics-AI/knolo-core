# AdGuard Home Encrypted DNS (DoH/DoQ/DoT), Upstream Bootstrapping & Client Filtering Pack

Original Apache-2.0 engineering runbook covering AdGuard Home DoQ/DoH TLS termination, optimistic caching, per-client CIDR policies, and dual-node config sync.

## Included Skills
- `doq-doh-tls-and-bootstrap-resolvers` - DoQ/DoH TLS Termination & Bootstrap Resolvers
- `optimistic-cache-and-rate-limit-guardrails` - Optimistic DNS Caching & Query Rate Limits
- `client-tags-and-querylog-retention-hygiene` - Per-Client Filtering & Query Log Retention

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 997e0adbadb8d84bdc6116eefac85096bff87b091b9c48a60b5a35dca684af70`)
- Verified `stateRoot`: `sha256-1129579b950226b89f3e8c2bf7f032c3b6ea0f044509fa61a24cb430fa234e9f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/adguard-home-dns-over-quic-upstream-filtering-pack/build.mjs
node examples/adguard-home-dns-over-quic-upstream-filtering-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
