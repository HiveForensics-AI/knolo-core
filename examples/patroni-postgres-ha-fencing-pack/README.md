# Patroni PostgreSQL High Availability, DCS Leader Locks & Split-Brain Fencing Knowledge Pack

High-availability PostgreSQL runbooks for Patroni etcd/Consul leader leases, synchronous replication safeguards, and split-brain watchdog fencing.

## Included Skills
- `patroni-dcs-ttl-and-watchdog-fencing` - DCS Leader Lease Tuning, Linux Watchdog Fencing & Split-Brain Prevention
- `patroni-synchronous-mode-and-lag-bounds` - synchronous_mode_strict Safety, maximum_lag_on_failover & Slot Sync
- `patroni-rest-api-routing-and-switchovers` - HAProxy REST Health Checks, Controlled Switchovers & Pause Mode Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 64f13121f52252556614b0e2ba540a508b0a71083119a00ca9ed3bd889418fe6`)
- Verified `stateRoot`: `sha256-0759c341a49ece3adf15a00c645fb854efca86d611a3580dcd7a1ea60325b1c8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/patroni-postgres-ha-fencing-pack/build.mjs
node examples/patroni-postgres-ha-fencing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
