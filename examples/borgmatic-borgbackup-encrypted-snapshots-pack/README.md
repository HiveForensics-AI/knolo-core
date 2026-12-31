# borgmatic & BorgBackup Deduplicated Encrypted Backups, PostgreSQL/MySQL Hooks, Check Drills & Append-Only Repos Pack

Original Apache-2.0 engineering runbook covering borgmatic declarative YAML configs, database dump hooks, append-only SSH repo isolation, and scheduled check/compact verification.

## Included Skills
- `repokey-encryption-and-append-only-ssh` - repokey-blake2 Escrow & Append-Only Ransomware Isolation
- `native-database-hooks-and-monitoring-pings` - Consistent Database Hooks & Dead-Man's-Switch Alerting
- `tiered-checks-pruning-and-compact-runs` - Incremental Data Integrity Checks, Pruning & Compaction

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bb809f5853130407636c459fc113695b21b02b207d758548f23e46dd7c2959a6`)
- Verified `stateRoot`: `sha256-129fc1bc239270d288c354a5fab3553c6f5301dcf6c92b7985562d847e04777a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/borgmatic-borgbackup-encrypted-snapshots-pack/build.mjs
node examples/borgmatic-borgbackup-encrypted-snapshots-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
