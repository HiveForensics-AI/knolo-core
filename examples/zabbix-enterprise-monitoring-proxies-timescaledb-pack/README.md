# Zabbix Enterprise Infrastructure Monitoring, Active Proxies, TimescaleDB Partitioning & HA Server Operations Pack

Original Apache-2.0 engineering runbook covering Zabbix HA active-standby servers, TimescaleDB hypertable compression, active Proxy buffering, and poller/cache queue tuning.

## Included Skills
- `timescaledb-hypertables-and-housekeeper-tuning` - TimescaleDB Hypertable Compression & Housekeeper Hygiene
- `active-proxies-and-psk-tls-buffering` - Distributed Active Proxies, TLS PSK & Outage Buffering
- `ha-cluster-failover-and-template-gitops` - Native Zabbix Server HA & Declarative Template Governance

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 44d5b96c433c63d91d5d63a1f7e544cf6a6973b15915ccaa09d044c03db4366a`)
- Verified `stateRoot`: `sha256-752f31a6e96184bda16f854911e4a738a5de565d125951b543449253f261a565`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zabbix-enterprise-monitoring-proxies-timescaledb-pack/build.mjs
node examples/zabbix-enterprise-monitoring-proxies-timescaledb-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
