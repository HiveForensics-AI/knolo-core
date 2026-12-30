# Healthchecks.io Self-Hosted Cron Dead-Man's-Switch Monitoring, Grace Windows & Multi-Channel Alerts Knowledge Pack

Original Apache-2.0 engineering runbook covering Healthchecks start/fail/exit-code pings, cron/timezone grace calibration, PostgreSQL persistence, and PagerDuty/Slack alerts.

## Included Skills
- `start-fail-and-exit-code-pings` - Start/Exit-Code Instrumentation & Actionable Error Payloads
- `cron-schedule-timezone-and-grace-calibration` - UTC Schedule Alignment & Realistic Grace-Window Calibration
- `out-of-band-hosting-and-alert-routing` - Out-of-Band Hosting & Tag-Based Alert Escalation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 233067be73a342ed16e5be0d45ebaba278222c53e0c9f9385046346ffb7d6f81`)
- Verified `stateRoot`: `sha256-1d98ef49aee958c680ea7931d6e70501b440aa829c78736227b15bb06fdb6931`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/healthchecks-cron-deadmans-switch-ops-pack/build.mjs
node examples/healthchecks-cron-deadmans-switch-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
