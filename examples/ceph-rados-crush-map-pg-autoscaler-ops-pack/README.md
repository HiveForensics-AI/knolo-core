# Ceph RADOS CRUSH Maps, PG Autoscaler, BlueStore OSD & Recovery Throttling Pack

Original Apache-2.0 engineering runbook covering Ceph BlueStore WAL/DB NVMe sizing, CRUSH failure-domain rules, PG autoscaler guardrails, and mClock recovery QoS.

## Included Skills
- `crush-failure-domains-and-pg-sizing` - CRUSH Host/Rack Failure Domains & PG Autoscaler Guardrails
- `bluestore-wal-db-and-mclock-recovery` - BlueStore NVMe RocksDB/WAL Sizing & mClock Recovery QoS

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2136e5e0da71234c3e446e749f22c1ff0ef64e17bb5d29b9b613975e43a846a2`)
- Verified `stateRoot`: `sha256-45c719543cd8693026ee3b32a19aef514f15756c4b6891bca22d502504404a05`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/ceph-rados-crush-map-pg-autoscaler-ops-pack/build.mjs
node examples/ceph-rados-crush-map-pg-autoscaler-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
