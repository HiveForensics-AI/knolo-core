# Vitess VTGate, VTTablet & VReplication Online Resharding Operations Pack

Original Apache-2.0 engineering runbook covering Vitess VSchema shard keys, VReplication MoveTables/Reshard cutovers, VDiff2 verification, and tablet throttling.

## Included Skills
- `vschema-shard-keys-and-query-planning` - VSchema Primary Vindex Selection & Scatter-Query Prevention
- `vreplication-reshard-vdiff2-cutover` - VReplication Online Resharding & VDiff2 Consistency Proof

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 9cf0db6da343bd35c35b61a66c7d440f5809f24a0a49bf67c8d3b34110bebfef`)
- Verified `stateRoot`: `sha256-d646e6aa205471862b743d4707083c1ce39637e5f8df123c38518b0c69d67e83`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/vitess-vtgate-vttablet-sharding-vreplication-pack/build.mjs
node examples/vitess-vtgate-vttablet-sharding-vreplication-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
