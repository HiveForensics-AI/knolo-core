# ISC Kea DHCP High-Availability Hot-Standby, Lease Database Hygiene & DDNS Updates Knowledge Pack

Enterprise DHCP operations for ISC Kea HA hot-standby/load-balancing pairs, memfile vs SQL lease backends, kea-dhcp4 -t config checks, and TSIG DDNS updates.

## Included Skills
- `kea-dhcp-ha-hot-standby-and-failover` - Kea HA Hot-Standby/Load-Balancing, Heartbeat Timers & TLS Control Agent
- `kea-dhcp-lease-backends-and-lfc` - Memfile LFC Compaction vs PostgreSQL Lease Backends & Pool Utilization Alerts
- `kea-dhcp-ddns-tsig-and-ci-validation` - Config Validation (kea-dhcp4 -t), TSIG-Signed DDNS & Static Reservation Uniqueness

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bd2b04ada8f0a0ce163c37a9c7e4ab8ca61cced1d7b6d216aaf51d6a4465c34b`)
- Verified `stateRoot`: `sha256-91ac84a632ae11941f31812e7971fe0e7a9cd543b39db1a4622feef9522abbd0`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kea-dhcp-ha-failover-leases-pack/build.mjs
node examples/kea-dhcp-ha-failover-leases-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
