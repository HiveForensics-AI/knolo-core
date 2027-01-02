# BIND 9 Authoritative Zones, Inline DNSSEC Signing & Response Policy Zones (RPZ) Knowledge Pack

Authoritative and recursive DNS engineering for BIND 9 dnssec-policy automation, split-horizon views, TSIG zone transfers, and RPZ threat blocking.

## Included Skills
- `bind9-inline-dnssec-policy-and-ds` - Automated dnssec-policy (KASP), ECDSA P-256 & Safe DS Rollover
- `bind9-tsig-transfers-and-zone-checks` - TSIG-Authenticated AXFR/IXFR, named-checkzone CI & SOA Serial Discipline
- `bind9-rpz-and-response-rate-limiting` - Response Policy Zones (RPZ), QNAME Minimization & RRL Amplification Defense

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 77711b2a2ae00b302a2f680e630207fcb23f4fc0591bd37b6742ec3604b5fcd4`)
- Verified `stateRoot`: `sha256-cdcf2876591322dfb5f18d9b1e02607f6d1c87a8e9e82f377b200af83ccf143a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bind9-authoritative-rpz-dnssec-pack/build.mjs
node examples/bind9-authoritative-rpz-dnssec-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
