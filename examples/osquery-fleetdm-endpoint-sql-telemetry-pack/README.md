# osquery & FleetDM Endpoint SQL Telemetry, Distributed Query Packs & FIM Performance Guardrails Knowledge Pack

Original Apache-2.0 engineering runbook covering osquery watchdog CPU/RAM caps, differential scheduled query packs, FleetDM MySQL/Redis scaling, and SIEM log streaming.

## Included Skills
- `watchdog-limits-and-differential-packs` - osquery Watchdog Guardrails & Differential Telemetry Packs
- `avoid-unbounded-file-hash-scans` - Safe SQL Query Authoring: Bounding File & Hash Scans
- `fleetdm-ha-and-siem-log-pipelines` - Stateless FleetDM Scaling & Streaming SIEM Log Pipelines

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b313baddba77d60ea8dd02b621aa66798ce6e27a8b5e6a2020d8d8170d803ec1`)
- Verified `stateRoot`: `sha256-bef46bacf62bb2d84916cf0e3b2ce2fe50ba61a3741ff2da285a864eb26407a8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/osquery-fleetdm-endpoint-sql-telemetry-pack/build.mjs
node examples/osquery-fleetdm-endpoint-sql-telemetry-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
