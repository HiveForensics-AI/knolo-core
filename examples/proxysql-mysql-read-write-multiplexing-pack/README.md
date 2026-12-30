# ProxySQL MySQL Connection Multiplexing, Query Rules Read/Write Splitting & Replication Lag Guardrails Knowledge Pack

Original Apache-2.0 engineering runbook covering ProxySQL hostgroup routing, transaction-safe connection multiplexing, replication-lag shunning, and admin runtime persistence.

## Included Skills
- `hostgroups-and-replication-lag-shunning` - Hostgroup Failover Detection & Replication-Lag Shunning
- `read-write-query-rules-and-multiplexing` - Deterministic Query Rules & Multiplexing Hygiene
- `admin-memory-runtime-disk-persistence` - Three-Layer Config Promotion & Query Digest Profiling

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 17c0e65576e10e931cfded0939021b04b4d60fb52725efab4ec5b69dc3ffd0e6`)
- Verified `stateRoot`: `sha256-d2fce1058e08931c26ea56d619f743de275694105d368d8caf8577946879a4b7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/proxysql-mysql-read-write-multiplexing-pack/build.mjs
node examples/proxysql-mysql-read-write-multiplexing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
