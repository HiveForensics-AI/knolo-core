# Faktory Polyglot Background Job Server, RocksDB Durability, Worker Concurrency & Batch Workflows Knowledge Pack

Original Apache-2.0 engineering runbook covering Faktory centralized RocksDB job broker HA, polyglot Go/Ruby/Python/Node workers, TLS/password auth, and queue monitoring.

## Included Skills
- `polyglot-contract-schemas-and-versioning` - Versioned Polyglot Job Contracts & Strict Queue Routing
- `reserve-for-timeouts-and-idempotent-retries` - Safe reserve_for Leases & Idempotent Retry Design
- `rocksdb-backups-and-tls-password-hardening` - RocksDB Volume Persistence, Auth Hardening & Dead-Queue Alerts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9dd1e924b2216a0d7b4f1fc94d979634570f3f3ec3dd5754806c17bae2daf869`)
- Verified `stateRoot`: `sha256-968edd1d50747ae9e17f9d4bcbe19bf1c4d1474311486cdc635e33657b85c81f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/faktory-polyglot-background-job-broker-pack/build.mjs
node examples/faktory-polyglot-background-job-broker-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
