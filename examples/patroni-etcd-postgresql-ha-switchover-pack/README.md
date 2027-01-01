# Patroni & etcd PostgreSQL High-Availability Switchover & Fencing Pack

Original Apache-2.0 engineering runbook covering Patroni DCS leader leases, pg_rewind fencing, synchronous_standby_names, and zero-split-brain failover.

## Included Skills
- `dcs-leader-lease-and-watchdog` - DCS Leader Lease Tuning & Linux Softdog Watchdog Fencing
- `synchronous-replication-and-switchover` - Synchronous Commit Quorum & Controlled Switchover Drills

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b6e9550b7cb019ca7d3d07df777ea08e4a15b15af34a4d99d16f2b095a0f9b2b`)
- Verified `stateRoot`: `sha256-4955fc0b998521473987388104fc63f0be7980bf725a31d007c94bd3bd2f2bc0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/patroni-etcd-postgresql-ha-switchover-pack/build.mjs
node examples/patroni-etcd-postgresql-ha-switchover-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
