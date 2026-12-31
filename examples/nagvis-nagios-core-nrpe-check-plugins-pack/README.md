# Nagios Core Enterprise Host/Service Monitoring, NCPA/NRPE TLS Checks, Flapping & Notification Escalations Pack

Original Apache-2.0 engineering runbook covering Nagios Core config preflight verification, NCPA token-authenticated TLS agents, service dependencies, and state-retention backups.

## Included Skills
- `ncpa-tls-agents-and-preflight-config-validation` - NCPA TLS Agent Security & Mandatory Preflight Validation
- `host-parent-topology-and-escalation-chains` - Parent Topology Suppression & Escalation Policy Hygiene
- `retention-dat-and-check-result-tuning` - State Retention Backups & tmpfs Check-Result Throughput

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6ec9672b5a5ebb634d72453e9b69f38276ac92a688d0d79fa92ef09eb0879f73`)
- Verified `stateRoot`: `sha256-368063187e17727d65467ab0595dfa4b9d770dad6ebdc5c351bbac6d616982f9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nagvis-nagios-core-nrpe-check-plugins-pack/build.mjs
node examples/nagvis-nagios-core-nrpe-check-plugins-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
