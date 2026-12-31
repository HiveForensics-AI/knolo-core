# Pgpool-II PostgreSQL Connection Pooling, Read/Write Query Splitting, Watchdog HA & Health-Check Fencing Knowledge Pack

Original Apache-2.0 engineering runbook covering Pgpool-II streaming-replication read/write splitting, Watchdog quorum VIP failover, SCRAM-SHA-256 pool_passwd auth, and split-brain prevention.

## Included Skills
- `watchdog-quorum-and-split-brain-fencing` - Pgpool-II Watchdog Quorum & Split-Brain Failover Fencing
- `read-write-splitting-and-replication-delay-guard` - Safe Read/Write Splitting & Replication Lag Thresholds
- `scram-sha256-auth-and-num-init-children-sizing` - SCRAM-SHA-256 Authentication & Child Process Capacity Sizing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: eec0035f2128953e5223853e6dc7be5645eddf035161d4c2356b64dc515462a6`)
- Verified `stateRoot`: `sha256-fe13a7fec17f5fb7233094431e679773125ee96df3eb4b67c9a6068bed7d1621`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/pgpool2-postgres-loadbalancing-watchdog-pack/build.mjs
node examples/pgpool2-postgres-loadbalancing-watchdog-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
