# Prometheus Alertmanager Routing Trees, Inhibition Rules, Silences & HA Mesh Pack

Original Apache-2.0 engineering runbook covering Alertmanager gossip HA clustering, group_wait/group_interval tuning, inhibition hierarchies, and dead-man snitch checks.

## Included Skills
- `routing-grouping-and-inhibition-trees` - Hierarchical Alert Grouping & Root-Cause Inhibition Rules
- `gossip-ha-and-watchdog-heartbeat` - Alertmanager Gossip Mesh HA & Watchdog Dead-Man Switch

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5a4a78c090f7faaf8d713f4beda5dda595b7cfdcc98ec6b9bd1b2e0eb2911911`)
- Verified `stateRoot`: `sha256-d827b719e7692dcbe1ff508f42d2ec51bd3f2998881bd3ee96cd857b72c2327f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/alertmanager-inhibition-grouping-routing-pack/build.mjs
node examples/alertmanager-inhibition-grouping-routing-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
