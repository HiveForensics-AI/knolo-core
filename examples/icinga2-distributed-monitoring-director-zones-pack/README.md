# Icinga 2 Distributed Zone Monitoring, PKI Agent Trust, Icinga Director GitOps & InfluxDB/Prometheus Export Pack

Original Apache-2.0 engineering runbook covering Icinga 2 Master/Satellite/Agent PKI zones, Icinga Director automation imports, IcingaDB Redis/SQL backend, and notification escalation.

## Included Skills
- `master-satellite-agent-pki-zone-hierarchy` - Icinga 2 PKI Zone Hierarchy & Top-Down Config Sync
- `icingadb-redis-backend-and-director-imports` - IcingaDB Redis Performance & Director Inventory Automation
- `apply-rules-and-flapping-downtime-hygiene` - Tag-Driven Apply Rules & Alert Fatigue Prevention

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4de65cf04981712b8c2b0cc18182ac20d01157ac9fae4a59a38c528e163b7aa9`)
- Verified `stateRoot`: `sha256-262230d282a540077dd9a0910e007500cabe0508148711c3b97201bac7f49a83`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/icinga2-distributed-monitoring-director-zones-pack/build.mjs
node examples/icinga2-distributed-monitoring-director-zones-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
