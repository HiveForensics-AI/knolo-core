# SaltStack Master/Minion PKI, Encrypted Pillar, Event Reactor & Highstate Rollout Pack

Original Apache-2.0 engineering runbook covering Salt Master key hygiene, GPG-encrypted Pillars, state orchestration batching, and syndic/reactor security.

## Included Skills
- `master-pki-and-gpg-pillar-encryption` - Minion PKI Verification & GPG-Encrypted Pillars
- `batch-highstate-and-test-mode-rollouts` - Batched state.apply & Dry-Run Rollout Discipline
- `reactor-event-bus-and-returner-hygiene` - Event Bus Reactors & Master Worker Sizing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b621e2887502ff22eb518c5ad73e5fa0c932f2ae9ff4f356dec66b3bb008347d`)
- Verified `stateRoot`: `sha256-002eb9acdf1830526bcb4d3ac5bf66320613e35e272f7930f62cad12b5d526d5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/saltstack-minion-pillar-reactor-hardening-pack/build.mjs
node examples/saltstack-minion-pillar-reactor-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
