# Opsgenie Alert Deduplication, Escalation Policies & Heartbeat Watchdogs Knowledge Pack

Original Apache-2.0 engineering runbook covering Opsgenie alias-based alert deduplication, routing rules, dead-man's-switch Heartbeats, and auto-close hygiene.

## Included Skills
- `alias-deduplication-and-priority` - Opsgenie Alert Alias Deduplication, Priority Mapping & Auto-Close
- `dead-mans-switch-heartbeats` - Heartbeat Watchdogs for Cron Jobs & Monitoring Pipeline Health
- `schedules-overrides-and-maintenance` - On-Call Schedule Handoffs, Escalation Fallbacks & Maintenance Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3c258b25fba4a2ea8dd9dcc32f75589dd2b263140295f5394b3ca31b6964ddf4`)
- Verified `stateRoot`: `sha256-ce2e87fc802c5b15dc7055842dfdc2402760d3a71d21f85226b938702a9f732e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opsgenie-alert-routing-heartbeats-pack/build.mjs
node examples/opsgenie-alert-routing-heartbeats-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
