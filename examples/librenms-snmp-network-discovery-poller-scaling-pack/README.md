# LibreNMS Network Monitoring, Distributed Pollers, RRDcached I/O Tuning, SNMPv3 Hardening & Oxidized Config Backups Pack

Original Apache-2.0 engineering runbook covering LibreNMS SNMPv3 authPriv polling, Dispatcher Service + RRDcached scaling, Oxidized Git config archiving, and alert transport routing.

## Included Skills
- `snmpv3-authpriv-and-dispatcher-poller-scaling` - SNMPv3 Hardening & Distributed Poller Scaling
- `rrdcached-io-offload-and-validate-checks` - RRDcached IOPS Relief & Post-Update Health Validation
- `oxidized-config-versioning-and-syslog-alerts` - Oxidized Network Config Archiving & Actionable Alert Rules

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5fd3338203328af758cbad70fc61598b4c48ee8ef37cc5fd3594179207f3fe1b`)
- Verified `stateRoot`: `sha256-1aec3e216db8e0bd0a79d9625c68e9bcf9b13bc3c478a4ee5f5b5d26aaf66d6a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/librenms-snmp-network-discovery-poller-scaling-pack/build.mjs
node examples/librenms-snmp-network-discovery-poller-scaling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
