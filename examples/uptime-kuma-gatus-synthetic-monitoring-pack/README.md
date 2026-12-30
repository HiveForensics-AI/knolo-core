# Uptime Kuma & Gatus Synthetic Endpoint Monitoring, External Vantage Probes & Alert Escalation Knowledge Pack

Original Apache-2.0 engineering runbook covering Gatus GitOps declarative YAML health checks, Uptime Kuma SQLite/heartbeat monitoring, TLS expiry alerts, and external hosting.

## Included Skills
- `external-vantage-and-declarative-gatus` - Out-of-Band Vantage Placement & Declarative Gatus Conditions
- `failure-thresholds-and-heartbeat-deadmans` - Anti-Flap Failure Thresholds & Dead-Man's-Switch Heartbeats
- `storage-persistence-and-status-page-hygiene` - Persistent Probe History & Public Status-Page Sanitization

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 41cebea0197c787b69c678023cff3c6a28be062b686096bdeaa16134d44f2966`)
- Verified `stateRoot`: `sha256-e3043e89e858f7108f428aa2fd99933edb32ad293a7da1dd368991ce3e6a94ab`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/uptime-kuma-gatus-synthetic-monitoring-pack/build.mjs
node examples/uptime-kuma-gatus-synthetic-monitoring-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
