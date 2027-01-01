# GoatCounter Privacy-First Web Analytics, SQLite/PostgreSQL Sizing, Reverse Proxy & Exports Pack

Original Apache-2.0 engineering runbook covering GoatCounter single-binary deployment, SQLite WAL vs PostgreSQL scaling, trusted X-Forwarded-For headers, and CSV/SQL backups.

## Included Skills
- `single-binary-proxy-and-client-ip-headers` - Reverse Proxy X-Forwarded-For & Privacy Hashing
- `sqlite-wal-vs-postgres-scaling` - SQLite WAL Mode vs PostgreSQL Scaling & Disk Hygiene
- `api-token-scoping-and-systemd-hardening` - Read-Only API Tokens & systemd Isolation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fd3f758ef7572bb733dc92b9a694fc76e9411954f383567dda58f63435bfb15f`)
- Verified `stateRoot`: `sha256-9e60b5a84e17d3721731b4cc9a9d792c381854ffa7e2aacde72173e0d3c482e5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/goatcounter-lightweight-privacy-analytics-ops-pack/build.mjs
node examples/goatcounter-lightweight-privacy-analytics-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
