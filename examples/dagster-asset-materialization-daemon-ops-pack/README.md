# Dagster Software-Defined Assets, Daemon Sensors & Code Location Isolation Pack

Original Apache-2.0 engineering runbook covering Dagster gRPC code servers, partitioned asset backfills, concurrency pools, and run-coordinator queue limits.

## Included Skills
- `code-location-isolation-and-run-queues` - gRPC Code Location Isolation & QueuedRunCoordinator Limits
- `partitioned-backfills-and-freshness-policies` - Partitioned Asset Backfills & Declarative Freshness Checks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 49eaa4f27621d3fcbb490e1bd528367b611515595ce8ee9be1dafc32416d3e0b`)
- Verified `stateRoot`: `sha256-b043273ced091dd5f6c45e94b3f6365fa6f736a91ac8b5e2c075260f9c75f3dc`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/dagster-asset-materialization-daemon-ops-pack/build.mjs
node examples/dagster-asset-materialization-daemon-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
