# Kubernetes ExternalDNS TXT Ownership Registry, sync vs upsert-only & Domain Filters Knowledge Pack

Safe Kubernetes DNS automation for ExternalDNS TXT owner IDs, narrow domain-filter scoping, upsert-only deletion protection, and cloud API rate-limit control.

## Included Skills
- `external-dns-txt-ownership-and-prefix` - Unique --txt-owner-id Per Cluster, TXT Prefix Hygiene & Preventing Record Hijacks
- `external-dns-policy-and-domain-filters` - Scoped --domain-filter / --zone-id-filter & Choosing upsert-only vs sync Safely
- `external-dns-ttl-and-api-throttling` - Balanced Record TTLs, Sync Interval Tuning & Provider Rate-Limit Protection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d30ec1298003c1098d98e04886f0d75de180f54ac46f9f9782bffdbf76c35557`)
- Verified `stateRoot`: `sha256-8bc5fcfa743395a25de785501ef9256189f9f3525b5321883350b5caa5f4572f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/external-dns-txt-ownership-records-pack/build.mjs
node examples/external-dns-txt-ownership-records-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
