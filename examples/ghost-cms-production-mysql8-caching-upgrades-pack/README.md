# Ghost CMS Production Operations, MySQL 8, Nginx Caching, Mailgun Bulk & Zero-Downtime Upgrades Pack

Original Apache-2.0 engineering runbook covering Ghost CLI/Docker deployments, MySQL 8 requirement, member-cookie cache bypass, newsletter SMTP isolation, and backup routines.

## Included Skills
- `nginx-cache-bypass-for-members-and-admin` - Nginx Microcaching & Member Cookie Bypass Rules
- `mysql8-isolation-and-newsletter-mail-split` - MySQL 8 Backend & Transactional vs Bulk Mail Split
- `safe-ghost-upgrades-and-theme-gscan` - Theme gscan Validation & Zero-Surprise Ghost Upgrades

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: a8ccbc88e7c839c1e6a3687d41db30d8cf8731c2cb64d91ed657de750e87e96f`)
- Verified `stateRoot`: `sha256-1b30f14a86d003fdf7f817dbf8e2ae2749ee5eefd4201a6135ac9e768309bd70`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ghost-cms-production-mysql8-caching-upgrades-pack/build.mjs
node examples/ghost-cms-production-mysql8-caching-upgrades-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
