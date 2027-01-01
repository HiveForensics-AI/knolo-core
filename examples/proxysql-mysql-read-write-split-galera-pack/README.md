# ProxySQL MySQL/InnoDB Read-Write Splitting, Mirroring & Hostgroup Pack

Original Apache-2.0 engineering runbook covering ProxySQL query rules, replication lag shunning, connection multiplexing, and runtime-to-disk config persistence.

## Included Skills
- `query-rules-and-replication-lag-shunning` - Deterministic Query Rules & Lag-Aware Read Splitting
- `connection-multiplexing-and-fast-routing` - Multiplexing Diagnostics & Backend Failover Shunning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bdb11e4ae33714a78360ae9934390a89e1ec3b4c44a3a26a9ff5000f3486fe7f`)
- Verified `stateRoot`: `sha256-5e74bc1dc06d3461b73f9a960bb09210d94f362b69ca0b2edcbc0df58c26884c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/proxysql-mysql-read-write-split-galera-pack/build.mjs
node examples/proxysql-mysql-read-write-split-galera-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
