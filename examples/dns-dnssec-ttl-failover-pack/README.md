# DNS Negative Caching, DNSSEC Key Rollover & Split-Horizon Safety Knowledge Pack

Apache-2.0 networking reliability pack for DNS TTL planning, SOA negative caching, zero-downtime DNSSEC KSK/ZSK rollovers, and resolver timeout tuning.

## Included Skills
- `dns-ttl-negative-caching` - DNS TTL Cutover Windows, SOA Negative Caching & Resolver Retries
- `dns-dnssec-key-rollover` - DNSSEC DnssecPrePublishRollover, DS Record Sync & RRSIG Expiry Alerts
- `dns-caa-dmarc-hijack-guards` - DNS CAA Records, Dangling CNAME Prevention & Registrar Lock

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 508cf744cd8b68c80abdd1148b8f0ed98bf280cadab4d5e0f3c5c078f95e620b`)
- Verified `stateRoot`: `sha256-b221235b3a8536cb05cf2f8437a42b2bbcfb69a7ea16feb0dd750f6c8b6d2a0a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dns-dnssec-ttl-failover-pack/build.mjs
node examples/dns-dnssec-ttl-failover-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
