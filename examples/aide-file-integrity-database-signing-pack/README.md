# AIDE Host File Integrity Monitoring, Signed Baseline Databases & Noise Exclusion Pack

Original Apache-2.0 engineering runbook covering AIDE cryptographic hash baselines, detached GPG database verification, package-upgrade re-baselining, and cron reporting.

## Included Skills
- `sha256-baseline-and-volatile-path-rules` - SHA-256 Baseline Rules & Volatile Path Exclusions
- `offline-baseline-signing-and-verification` - Detached GPG Baseline Signing & Read-Only Storage
- `package-hook-rebaseline-and-alert-routing` - Controlled Upgrade Re-Baselining & Alert Triage

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4ffc26a84ee2152423270dd2073bdbd332c374f2e5c6af3fedde37f2a58673e1`)
- Verified `stateRoot`: `sha256-4d0184b44c388875d1fc0af41b1df47243d623f5d2ce7bc7669f9ce038381284`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aide-file-integrity-database-signing-pack/build.mjs
node examples/aide-file-integrity-database-signing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
