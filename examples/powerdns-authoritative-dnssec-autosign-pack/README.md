# PowerDNS Authoritative Server DNSSEC Signing, MySQL/PostgreSQL Backends & Secondary AXFR/IXFR Knowledge Pack

Original Apache-2.0 engineering runbook covering PowerDNS gpgsql/gmysql backend tuning, automated DNSSEC key rollovers, TSIG-authenticated AXFR/IXFR, and cache sizing.

## Included Skills
- `tsig-axfr-ixfr-and-hidden-primary` - Hidden-Primary Architecture & TSIG-Authenticated Zone Transfers
- `dnssec-ecdsa-signing-and-key-backups` - Automated ECDSA DNSSEC Signing & Cryptokey Escrow
- `packet-cache-and-api-hardening` - Packet-Cache Tuning & REST API Security Hardening

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7fde34d8c1da7ec6a82aae045e0110c13be6752ae11e36dda21da42a69098c6f`)
- Verified `stateRoot`: `sha256-3216e012298fdb44d04f9ab6fdfdea1f658768a62e53f0338574be5341c8593c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/powerdns-authoritative-dnssec-autosign-pack/build.mjs
node examples/powerdns-authoritative-dnssec-autosign-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
