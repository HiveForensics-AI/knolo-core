# Prometheus Alertmanager Inhibition Rules, Grouping Timers & HA Gossip Mesh Knowledge Pack

Alerting pipeline engineering for Prometheus Alertmanager HA clustering, group_wait/repeat_interval tuning, inhibition suppression, and dead-man's-switch watchdogs.

## Included Skills
- `alertmanager-grouping-and-inhibition` - Alert Grouping Labels, group_wait/group_interval & Inhibition Rules
- `alertmanager-ha-gossip-and-silences` - HA Gossip Mesh (3 Replicas), Silence Expiry Discipline & No External Load Balancer
- `alertmanager-watchdog-and-for-clauses` - Watchdog Dead-Man's-Switch, Prometheus for: Durations & Template Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 3bf23ccbd16c4fc5ed4be1f4ac6848dda3ca59713ce7c44af7ec6b4670540d86`)
- Verified `stateRoot`: `sha256-d68e8efa333b2fa948e8195c3ab756486d1bda6e9a042f99ab2ec4f4f917f4f9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/prometheus-alertmanager-silences-inhibit-pack/build.mjs
node examples/prometheus-alertmanager-silences-inhibit-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
